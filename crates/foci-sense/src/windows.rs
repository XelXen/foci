//! Windows sensor: event-driven foreground and title tracking via WinEvent hooks,
//! process names via `QueryFullProcessImageNameW`, browser domains via UI Automation,
//! and idle edges via `GetLastInputInfo` sampled on a timer.
//!
//! Everything runs on one dedicated STA thread with its own message loop, because
//! out-of-context WinEvent hooks are delivered to the installing thread's queue.

use crate::{Sensed, Sensor, Timing, is_browser};
use foci_core::activity::domain_of;
use foci_core::{ActivityEvent, ActivityKind, Millis, WindowInfo};
use std::cell::RefCell;
use std::collections::HashMap;
use std::sync::mpsc::{self, Receiver, Sender};
use std::time::Instant;
use windows::Win32::Foundation::{CloseHandle, HWND};
use windows::Win32::System::Com::{
    CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED, CoCreateInstance, CoInitializeEx,
};
use windows::Win32::System::SystemInformation::GetTickCount;
use windows::Win32::System::Threading::{
    OpenProcess, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION, QueryFullProcessImageNameW,
};
use windows::Win32::UI::Accessibility::{
    CUIAutomation, HWINEVENTHOOK, IUIAutomation, IUIAutomationElement, IUIAutomationValuePattern,
    SetWinEventHook, TreeScope_Descendants, UIA_ControlTypePropertyId, UIA_EditControlTypeId,
    UIA_ValuePatternId, UnhookWinEvent,
};
use windows::Win32::UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO};
use windows::Win32::UI::WindowsAndMessaging::{
    CHILDID_SELF, DispatchMessageW, EVENT_OBJECT_NAMECHANGE, EVENT_SYSTEM_FOREGROUND,
    GetForegroundWindow, GetMessageW, GetWindowTextW, GetWindowThreadProcessId, KillTimer, MSG,
    OBJID_WINDOW, PostQuitMessage, SetTimer, WINEVENT_OUTOFCONTEXT, WINEVENT_SKIPOWNPROCESS,
    WM_TIMER,
};
use windows::core::{Interface, PWSTR};

#[derive(Debug, Clone, Copy)]
pub struct WindowsSensorConfig {
    /// No input for this long → `IdleStart`.
    pub idle_threshold_ms: u32,
    /// How often idle is sampled.
    pub idle_sample_ms: u32,
    /// Read browser URLs via UI Automation (domain only is kept).
    pub read_urls: bool,
}

impl Default for WindowsSensorConfig {
    fn default() -> Self {
        Self {
            idle_threshold_ms: 120_000,
            idle_sample_ms: 5_000,
            read_urls: true,
        }
    }
}

#[derive(Debug, Default, Clone, Copy)]
pub struct WindowsSensor {
    pub config: WindowsSensorConfig,
}

impl Sensor for WindowsSensor {
    fn subscribe(&self) -> Receiver<Sensed> {
        let (tx, rx) = mpsc::channel();
        let config = self.config;
        std::thread::Builder::new()
            .name("foci-sense".into())
            .spawn(move || run(config, tx))
            .map_err(|e| tracing::error!("failed to spawn sensor thread: {e}"))
            .ok();
        rx
    }
}

struct Ctx {
    tx: Sender<Sensed>,
    config: WindowsSensorConfig,
    epoch: Instant,
    uia: Option<IUIAutomation>,
    url_cache: HashMap<isize, IUIAutomationElement>,
    last: Option<(isize, WindowInfo)>,
    idle: bool,
}

thread_local! {
    static CTX: RefCell<Option<Ctx>> = const { RefCell::new(None) };
}

fn run(config: WindowsSensorConfig, tx: Sender<Sensed>) {
    // SAFETY: plain Win32/COM calls on a thread we own; handles are released below.
    unsafe {
        let uia = match CoInitializeEx(None, COINIT_APARTMENTTHREADED).ok() {
            Ok(()) => {
                CoCreateInstance::<_, IUIAutomation>(&CUIAutomation, None, CLSCTX_INPROC_SERVER)
                    .map_err(|e| tracing::info!("UI Automation unavailable, URLs disabled: {e}"))
                    .ok()
            }
            Err(e) => {
                tracing::info!("COM init failed, URLs disabled: {e}");
                None
            }
        };
        CTX.with(|c| {
            *c.borrow_mut() = Some(Ctx {
                tx,
                config,
                epoch: Instant::now(),
                uia,
                url_cache: HashMap::new(),
                last: None,
                idle: false,
            })
        });

        let flags = WINEVENT_OUTOFCONTEXT | WINEVENT_SKIPOWNPROCESS;
        let fg = SetWinEventHook(
            EVENT_SYSTEM_FOREGROUND,
            EVENT_SYSTEM_FOREGROUND,
            None,
            Some(on_event),
            0,
            0,
            flags,
        );
        let name = SetWinEventHook(
            EVENT_OBJECT_NAMECHANGE,
            EVENT_OBJECT_NAMECHANGE,
            None,
            Some(on_event),
            0,
            0,
            flags,
        );
        let timer = SetTimer(None, 0, config.idle_sample_ms, None);

        // Report the window that is already in front.
        emit_window(GetForegroundWindow(), true, 0);

        let mut msg = MSG::default();
        while GetMessageW(&mut msg, None, 0, 0).as_bool() {
            if msg.message == WM_TIMER {
                sample_idle();
            }
            DispatchMessageW(&msg);
        }

        let _ = KillTimer(None, timer);
        let _ = UnhookWinEvent(fg);
        let _ = UnhookWinEvent(name);
        CTX.with(|c| c.borrow_mut().take());
    }
}

unsafe extern "system" fn on_event(
    _hook: HWINEVENTHOOK,
    event: u32,
    hwnd: HWND,
    id_object: i32,
    id_child: i32,
    _thread: u32,
    event_ms: u32,
) {
    if hwnd.is_invalid() || id_object != OBJID_WINDOW.0 || id_child != CHILDID_SELF as i32 {
        return;
    }
    // SAFETY: GetTickCount/GetForegroundWindow have no preconditions.
    let latency = unsafe { GetTickCount() }.wrapping_sub(event_ms);
    if event == EVENT_SYSTEM_FOREGROUND {
        emit_window(hwnd, true, latency);
    } else if event == EVENT_OBJECT_NAMECHANGE && unsafe { GetForegroundWindow() } == hwnd {
        emit_window(hwnd, false, latency);
    }
}

fn emit_window(hwnd: HWND, foreground: bool, hook_latency_ms: u32) {
    if hwnd.is_invalid() {
        return;
    }
    CTX.with(|c| {
        let mut guard = c.borrow_mut();
        let Some(ctx) = guard.as_mut() else { return };
        let t0 = Instant::now();
        let app = process_name(hwnd).unwrap_or_default();
        let title = window_title(hwnd);
        let resolve_us = micros(t0);

        let t1 = Instant::now();
        let domain = if ctx.config.read_urls && is_browser(&app) {
            browser_domain(ctx, hwnd)
        } else {
            None
        };
        let url_us = if is_browser(&app) { micros(t1) } else { 0 };

        let window = WindowInfo { app, title, domain };
        let key = hwnd.0 as isize;
        if !foreground
            && ctx
                .last
                .as_ref()
                .is_some_and(|(k, w)| *k == key && *w == window)
        {
            return; // Name change that didn't change anything we report.
        }
        ctx.last = Some((key, window.clone()));
        let kind = if foreground {
            ActivityKind::Foreground { window }
        } else {
            ActivityKind::TitleChanged { window }
        };
        send(
            ctx,
            kind,
            Timing {
                hook_latency_ms,
                resolve_us,
                url_us,
            },
        );
    });
}

fn sample_idle() {
    CTX.with(|c| {
        let mut guard = c.borrow_mut();
        let Some(ctx) = guard.as_mut() else { return };
        let mut lii = LASTINPUTINFO {
            cbSize: size_of::<LASTINPUTINFO>() as u32,
            dwTime: 0,
        };
        // SAFETY: lii is a correctly sized out-parameter.
        if !unsafe { GetLastInputInfo(&mut lii) }.as_bool() {
            return;
        }
        let idle_ms = unsafe { GetTickCount() }.wrapping_sub(lii.dwTime);
        let now_idle = idle_ms >= ctx.config.idle_threshold_ms;
        if now_idle != ctx.idle {
            ctx.idle = now_idle;
            let kind = if now_idle {
                ActivityKind::IdleStart
            } else {
                ActivityKind::IdleEnd
            };
            send(ctx, kind, Timing::default());
        }
    });
}

fn send(ctx: &Ctx, kind: ActivityKind, timing: Timing) {
    let at: Millis = ctx.epoch.elapsed().as_millis() as Millis;
    if ctx
        .tx
        .send(Sensed {
            event: ActivityEvent { at, kind },
            timing,
        })
        .is_err()
    {
        // Receiver dropped: stop the loop.
        unsafe { PostQuitMessage(0) };
    }
}

fn process_name(hwnd: HWND) -> Option<String> {
    let mut pid = 0u32;
    // SAFETY: valid out-pointer; the process handle is closed before returning.
    unsafe {
        GetWindowThreadProcessId(hwnd, Some(&mut pid));
        let h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
        let mut buf = [0u16; 1024];
        let mut len = buf.len() as u32;
        let ok =
            QueryFullProcessImageNameW(h, PROCESS_NAME_WIN32, PWSTR(buf.as_mut_ptr()), &mut len);
        let _ = CloseHandle(h);
        ok.ok()?;
        let path = String::from_utf16_lossy(&buf[..len as usize]);
        path.rsplit(['\\', '/']).next().map(str::to_ascii_lowercase)
    }
}

fn window_title(hwnd: HWND) -> String {
    let mut buf = [0u16; 512];
    // SAFETY: buffer is valid for its length.
    let n = unsafe { GetWindowTextW(hwnd, &mut buf) };
    String::from_utf16_lossy(&buf[..n.max(0) as usize])
}

/// Read the address bar of a browser window and reduce it to a domain.
/// The address-bar element is cached per window ("cached element paths").
fn browser_domain(ctx: &mut Ctx, hwnd: HWND) -> Option<String> {
    let uia = ctx.uia.clone()?;
    let key = hwnd.0 as isize;
    let element = match ctx.url_cache.get(&key) {
        Some(e) => e.clone(),
        None => {
            let e = find_address_bar(&uia, hwnd)?;
            ctx.url_cache.insert(key, e.clone());
            e
        }
    };
    match read_value(&element) {
        Some(v) => domain_of(&v),
        None => {
            ctx.url_cache.remove(&key); // stale element (tab strip rebuilt, window closed)
            None
        }
    }
}

fn find_address_bar(uia: &IUIAutomation, hwnd: HWND) -> Option<IUIAutomationElement> {
    // SAFETY: COM calls on the STA thread that created `uia`.
    unsafe {
        let root = uia.ElementFromHandle(hwnd).ok()?;
        let cond = uia
            .CreatePropertyCondition(
                UIA_ControlTypePropertyId,
                &windows::Win32::System::Variant::VARIANT::from(UIA_EditControlTypeId.0),
            )
            .ok()?;
        root.FindFirst(TreeScope_Descendants, &cond).ok()
    }
}

fn read_value(element: &IUIAutomationElement) -> Option<String> {
    // SAFETY: COM calls on the owning STA thread.
    unsafe {
        let pattern = element.GetCurrentPattern(UIA_ValuePatternId).ok()?;
        let value: IUIAutomationValuePattern = pattern.cast().ok()?;
        Some(value.CurrentValue().ok()?.to_string())
    }
}

fn micros(since: Instant) -> u32 {
    since.elapsed().as_micros().min(u32::MAX as u128) as u32
}
