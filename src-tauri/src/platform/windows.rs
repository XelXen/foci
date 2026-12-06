//! Windows desktop adapter: global pointer polling and non-activating overlays.
//!
//! The Win32 entry points are declared directly instead of pulling the `windows`
//! crate in, which keeps the HWND marshalling independent of the version Tauri
//! links against.

use std::sync::atomic::Ordering;
use std::sync::Arc;
use std::time::{Duration, Instant};

use tauri::{AppHandle, Emitter};

use super::{EdgeEvent, EdgeWatch, ForegroundApp};

#[repr(C)]
struct Point {
    x: i32,
    y: i32,
}

#[repr(C)]
struct LastInputInfo {
    cb_size: u32,
    dw_time: u32,
}

#[link(name = "user32")]
extern "system" {
    fn GetCursorPos(point: *mut Point) -> i32;
    fn GetWindowLongPtrW(hwnd: isize, index: i32) -> isize;
    fn SetWindowLongPtrW(hwnd: isize, index: i32, value: isize) -> isize;
    fn GetForegroundWindow() -> isize;
    fn GetWindowThreadProcessId(hwnd: isize, pid: *mut u32) -> u32;
    fn GetWindowTextW(hwnd: isize, buffer: *mut u16, max_count: i32) -> i32;
    fn GetLastInputInfo(info: *mut LastInputInfo) -> i32;
    fn GetTickCount() -> u32;
}

#[link(name = "kernel32")]
extern "system" {
    fn OpenProcess(access: u32, inherit: i32, pid: u32) -> isize;
    fn QueryFullProcessImageNameW(
        process: isize,
        flags: u32,
        exe_name: *mut u16,
        size: *mut u32,
    ) -> i32;
    fn CloseHandle(handle: isize) -> i32;
}

const GWL_EXSTYLE: i32 = -20;
const WS_EX_TOOLWINDOW: isize = 0x0000_0080;
const WS_EX_NOACTIVATE: isize = 0x0800_0000;
const PROCESS_QUERY_LIMITED_INFORMATION: u32 = 0x1000;
const MAX_PATH_CHARS: usize = 512;

fn raw_handle(window: &tauri::WebviewWindow) -> Option<isize> {
    window.hwnd().ok().map(|hwnd| hwnd.0 as isize)
}

pub fn set_no_activate(window: &tauri::WebviewWindow) -> bool {
    let Some(hwnd) = raw_handle(window) else {
        return false;
    };
    unsafe {
        let current = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
        let next = current | WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW;
        SetWindowLongPtrW(hwnd, GWL_EXSTYLE, next) != 0
    }
}

pub fn cursor_position() -> Option<(i32, i32)> {
    let mut point = Point { x: 0, y: 0 };
    let ok = unsafe { GetCursorPos(&mut point) };
    if ok == 0 {
        None
    } else {
        Some((point.x, point.y))
    }
}

fn window_text(hwnd: isize) -> Option<String> {
    let mut buffer = [0u16; MAX_PATH_CHARS];
    let len = unsafe { GetWindowTextW(hwnd, buffer.as_mut_ptr(), MAX_PATH_CHARS as i32) };
    if len <= 0 {
        return None;
    }
    let text = String::from_utf16_lossy(&buffer[..len as usize]);
    let trimmed = text.trim();
    if trimmed.is_empty() {
        None
    } else {
        // Titles can be long; keep the sample small and bounded.
        Some(trimmed.chars().take(160).collect())
    }
}

/// Foreground process image name. Reads the process executable path through a
/// limited-information handle, so it works for elevated windows without needing
/// elevated rights. Window text is only read when the caller opted in.
pub fn foreground_app(with_title: bool) -> Option<ForegroundApp> {
    let hwnd = unsafe { GetForegroundWindow() };
    if hwnd == 0 {
        return None;
    }

    let mut pid: u32 = 0;
    unsafe { GetWindowThreadProcessId(hwnd, &mut pid) };
    if pid == 0 {
        return None;
    }

    let handle = unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid) };
    if handle == 0 {
        return None;
    }

    let mut buffer = [0u16; MAX_PATH_CHARS];
    let mut size = MAX_PATH_CHARS as u32;
    let ok = unsafe { QueryFullProcessImageNameW(handle, 0, buffer.as_mut_ptr(), &mut size) };
    unsafe { CloseHandle(handle) };
    if ok == 0 || size == 0 {
        return None;
    }

    let path = String::from_utf16_lossy(&buffer[..size as usize]);
    let exe = path
        .rsplit(['\\', '/'])
        .next()
        .unwrap_or(path.as_str())
        .to_string();
    if exe.is_empty() {
        return None;
    }

    Some(ForegroundApp {
        exe,
        title: if with_title { window_text(hwnd) } else { None },
    })
}

/// Seconds since the last input event. Uses the 32-bit tick counter, so the
/// subtraction is wrapping; sessions over 49 days are not a supported claim.
pub fn idle_seconds() -> Option<i64> {
    let mut info = LastInputInfo {
        cb_size: std::mem::size_of::<LastInputInfo>() as u32,
        dw_time: 0,
    };
    let ok = unsafe { GetLastInputInfo(&mut info) };
    if ok == 0 {
        return None;
    }
    let now = unsafe { GetTickCount() };
    let idle_ms = now.wrapping_sub(info.dw_time);
    Some((idle_ms / 1000) as i64)
}

const POLL_INTERVAL: Duration = Duration::from_millis(90);
const LEAVE_GRACE: Duration = Duration::from_millis(520);
/// Extra pixels the pointer must leave before the pill collapses, so jitter at
/// the boundary cannot flicker it.
const HYSTERESIS_PX: i32 = 10;

pub fn spawn_poll_loop(app: AppHandle, state: Arc<EdgeWatch>) {
    std::thread::spawn(move || {
        let mut was_near = false;
        let mut left_at: Option<Instant> = None;
        loop {
            std::thread::sleep(POLL_INTERVAL);

            if !state.enabled.load(Ordering::Relaxed) {
                if was_near {
                    was_near = false;
                    state.near.store(false, Ordering::Relaxed);
                    let _ = app.emit(
                        "foci://edge",
                        EdgeEvent {
                            near: false,
                            y_ratio: 0.5,
                            at_ms: now(),
                        },
                    );
                }
                continue;
            }

            let Some((x, y)) = cursor_position() else {
                continue;
            };
            let Ok(Some(monitor)) = app.primary_monitor() else {
                continue;
            };

            let origin = monitor.position();
            let size = monitor.size();
            let right = origin.x + size.width as i32;
            let top = origin.y;
            let height = size.height.max(1) as i32;
            let activation = state.activation_px.load(Ordering::Relaxed).max(1);

            let inside_enter = x >= right - activation;
            let inside_stay = x >= right - activation - HYSTERESIS_PX;

            let near = if was_near { inside_stay } else { inside_enter };

            if near {
                left_at = None;
            } else if was_near {
                match left_at {
                    None => left_at = Some(Instant::now()),
                    Some(since) if since.elapsed() >= LEAVE_GRACE => {}
                    Some(_) => continue,
                }
            }

            if near != was_near {
                was_near = near;
                state.near.store(near, Ordering::Relaxed);
                let y_ratio = ((y - top) as f64 / height as f64).clamp(0.0, 1.0);
                let _ = app.emit(
                    "foci://edge",
                    EdgeEvent {
                        near,
                        y_ratio,
                        at_ms: now(),
                    },
                );
            }
        }
    });
}

fn now() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Manual probe: it reads whatever window is actually in front, so it is
    /// ignored by default and run deliberately with `--ignored`.
    #[test]
    #[ignore = "reads the real desktop; run with cargo test --lib -- --ignored"]
    fn foreground_probe_reads_a_real_window() {
        let app = foreground_app(false).expect("a foreground window on an interactive desktop");
        assert!(!app.exe.is_empty(), "process image name is not empty");
        assert!(app.title.is_none(), "titles stay off unless opted in");
    }

    #[test]
    fn idle_reading_is_available() {
        let idle = idle_seconds().expect("idle time is readable");
        assert!(idle >= 0);
    }
}
