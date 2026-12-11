//! Win32 helpers for foci windows. All take a raw HWND (`isize`) so callers
//! don't depend on our `windows` crate version.

use windows::Win32::Foundation::HWND;
use windows::Win32::Graphics::Dwm::{
    DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_DONOTROUND, DWMWCP_ROUND, DwmSetWindowAttribute,
};
use windows::Win32::Graphics::Gdi::{CreateRoundRectRgn, SetWindowRgn};
use windows::Win32::UI::Shell::{
    QUNS_BUSY, QUNS_PRESENTATION_MODE, QUNS_RUNNING_D3D_FULL_SCREEN, SHQueryUserNotificationState,
};
use windows::Win32::UI::WindowsAndMessaging::{SetWindowDisplayAffinity, WDA_EXCLUDEFROMCAPTURE};

fn hwnd(raw: isize) -> HWND {
    HWND(raw as *mut core::ffi::c_void)
}

/// Clip a window to a rounded rectangle (capsule when radius ≥ h/2). Physical px.
pub fn set_round_region(raw: isize, width: i32, height: i32, radius: i32) -> bool {
    // SAFETY: the region handle is owned by the system after SetWindowRgn succeeds.
    unsafe {
        let d = (radius * 2).max(1);
        let rgn = CreateRoundRectRgn(0, 0, width + 1, height + 1, d, d);
        SetWindowRgn(hwnd(raw), Some(rgn), true) != 0
    }
}

/// Win11 DWM corner rounding (small fixed radius). No-op on Win10.
pub fn set_corner_rounding(raw: isize, round: bool) -> bool {
    let pref = if round {
        DWMWCP_ROUND
    } else {
        DWMWCP_DONOTROUND
    };
    // SAFETY: pointer to a correctly sized value for the attribute.
    unsafe {
        DwmSetWindowAttribute(
            hwnd(raw),
            DWMWA_WINDOW_CORNER_PREFERENCE,
            &pref as *const _ as *const core::ffi::c_void,
            size_of_val(&pref) as u32,
        )
        .is_ok()
    }
}

/// Keep foci out of screen captures (its own "look at my screen" included).
pub fn exclude_from_capture(raw: isize) -> bool {
    // SAFETY: plain call on a window we own.
    unsafe { SetWindowDisplayAffinity(hwnd(raw), WDA_EXCLUDEFROMCAPTURE).is_ok() }
}

/// True while the user presents, plays fullscreen D3D, or is otherwise busy:
/// foci hides the glow and suppresses everything (PLAN.md §1.5).
pub fn should_stay_quiet() -> bool {
    // SAFETY: out-parameter call.
    match unsafe { SHQueryUserNotificationState() } {
        Ok(s) => s == QUNS_PRESENTATION_MODE || s == QUNS_RUNNING_D3D_FULL_SCREEN || s == QUNS_BUSY,
        Err(_) => false,
    }
}
