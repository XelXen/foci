//! Raw Input listener for the edge push: a message-only window receives
//! relative mouse deltas (RIDEV_INPUTSINK) even when the cursor is clamped at
//! the screen edge, plus the cursor position at each delta.

use crate::edge_push::EdgeInput;
use foci_core::Millis;
use std::sync::mpsc::{self, Receiver, Sender};
use std::time::Instant;
use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, POINT, WPARAM};
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::UI::Input::{
    GetRawInputData, HRAWINPUT, MOUSE_MOVE_ABSOLUTE, RAWINPUT, RAWINPUTDEVICE, RAWINPUTHEADER,
    RID_INPUT, RIDEV_INPUTSINK, RIM_TYPEMOUSE, RegisterRawInputDevices,
};
use windows::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, DefWindowProcW, DispatchMessageW, GetCursorPos, GetMessageW, HWND_MESSAGE,
    MSG, PostQuitMessage, RegisterClassW, WINDOW_EX_STYLE, WM_INPUT, WNDCLASSW, WS_OVERLAPPED,
};
use windows::core::w;

struct Ctx {
    tx: Sender<EdgeInput>,
    epoch: Instant,
}

thread_local! {
    static CTX: std::cell::RefCell<Option<Ctx>> = const { std::cell::RefCell::new(None) };
}

/// Start listening on a dedicated thread. Dropping the receiver stops it at the next event.
pub fn listen() -> Receiver<EdgeInput> {
    let (tx, rx) = mpsc::channel();
    let spawned = std::thread::Builder::new()
        .name("foci-edge".into())
        .spawn(move || run(tx));
    if let Err(e) = spawned {
        tracing::error!("failed to spawn edge listener: {e}");
    }
    rx
}

fn run(tx: Sender<EdgeInput>) {
    CTX.with(|c| {
        *c.borrow_mut() = Some(Ctx {
            tx,
            epoch: Instant::now(),
        })
    });
    // SAFETY: standard window-class registration and a message loop on our own thread.
    unsafe {
        let Ok(module) = GetModuleHandleW(None) else {
            return;
        };
        let class = WNDCLASSW {
            lpfnWndProc: Some(wndproc),
            hInstance: module.into(),
            lpszClassName: w!("foci-edge-sink"),
            ..Default::default()
        };
        RegisterClassW(&class);
        let Ok(hwnd) = CreateWindowExW(
            WINDOW_EX_STYLE(0),
            w!("foci-edge-sink"),
            w!(""),
            WS_OVERLAPPED,
            0,
            0,
            0,
            0,
            Some(HWND_MESSAGE),
            None,
            Some(module.into()),
            None,
        ) else {
            tracing::info!(
                "edge push unavailable: message window creation failed (hotkey still works)"
            );
            return;
        };
        let dev = RAWINPUTDEVICE {
            usUsagePage: 0x01,
            usUsage: 0x02,
            dwFlags: RIDEV_INPUTSINK,
            hwndTarget: hwnd,
        };
        if RegisterRawInputDevices(&[dev], size_of::<RAWINPUTDEVICE>() as u32).is_err() {
            tracing::info!(
                "edge push unavailable: raw input registration failed (hotkey still works)"
            );
            return;
        }
        let mut msg = MSG::default();
        while GetMessageW(&mut msg, None, 0, 0).as_bool() {
            DispatchMessageW(&msg);
        }
    }
}

unsafe extern "system" fn wndproc(hwnd: HWND, msg: u32, wp: WPARAM, lp: LPARAM) -> LRESULT {
    if msg == WM_INPUT {
        handle_input(HRAWINPUT(lp.0 as *mut core::ffi::c_void));
    }
    // SAFETY: default processing (required for WM_INPUT cleanup).
    unsafe { DefWindowProcW(hwnd, msg, wp, lp) }
}

fn handle_input(h: HRAWINPUT) {
    let mut raw = RAWINPUT::default();
    let mut size = size_of::<RAWINPUT>() as u32;
    // SAFETY: buffer is a RAWINPUT of the advertised size.
    let n = unsafe {
        GetRawInputData(
            h,
            RID_INPUT,
            Some(&mut raw as *mut _ as *mut _),
            &mut size,
            size_of::<RAWINPUTHEADER>() as u32,
        )
    };
    if n == u32::MAX || raw.header.dwType != RIM_TYPEMOUSE.0 {
        return;
    }
    // SAFETY: dwType says the union holds mouse data.
    let mouse = unsafe { raw.data.mouse };
    if mouse.usFlags.0 & MOUSE_MOVE_ABSOLUTE.0 != 0 {
        return; // tablets / remote desktop: no relative motion to read
    }
    let mut p = POINT::default();
    // SAFETY: out-parameter.
    let has_pos = unsafe { GetCursorPos(&mut p) }.is_ok();
    CTX.with(|c| {
        let guard = c.borrow();
        let Some(ctx) = guard.as_ref() else { return };
        let at = ctx.epoch.elapsed().as_millis() as Millis;
        let ok = (!has_pos
            || ctx
                .tx
                .send(EdgeInput::Cursor { at, x: p.x, y: p.y })
                .is_ok())
            && ctx
                .tx
                .send(EdgeInput::Raw {
                    at,
                    dx: mouse.lLastX,
                })
                .is_ok();
        if !ok {
            // SAFETY: receiver gone → end the loop.
            unsafe { PostQuitMessage(0) };
        }
    });
}
