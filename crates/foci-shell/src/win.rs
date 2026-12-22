//! Win32 helpers for foci windows. All take a raw HWND (`isize`) so callers
//! don't depend on our `windows` crate version.

use windows::Win32::Foundation::HWND;
use windows::Win32::UI::Shell::{
    QUNS_BUSY, QUNS_PRESENTATION_MODE, QUNS_RUNNING_D3D_FULL_SCREEN, SHQueryUserNotificationState,
};
use windows::Win32::UI::WindowsAndMessaging::{SetWindowDisplayAffinity, WDA_EXCLUDEFROMCAPTURE};

fn hwnd(raw: isize) -> HWND {
    HWND(raw as *mut core::ffi::c_void)
}

/// Keep foci out of screen captures (its own "look at my screen" included).
pub fn exclude_from_capture(raw: isize) -> bool {
    // SAFETY: plain call on a window we own.
    unsafe { SetWindowDisplayAffinity(hwnd(raw), WDA_EXCLUDEFROMCAPTURE).is_ok() }
}

/// True while the user presents, plays fullscreen D3D, or is otherwise busy:
/// foci hides the glow and says nothing, as Windows does with its own notifications.
pub fn should_stay_quiet() -> bool {
    // SAFETY: out-parameter call.
    match unsafe { SHQueryUserNotificationState() } {
        Ok(s) => s == QUNS_PRESENTATION_MODE || s == QUNS_RUNNING_D3D_FULL_SCREEN || s == QUNS_BUSY,
        Err(_) => false,
    }
}
