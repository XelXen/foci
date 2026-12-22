//! Tries the edge push (ADR 0003). `edge_probe synth` drives the cursor to the right edge with
//! SendInput (restoring it afterwards) and checks that clamped deltas still
//! arrive and reveal; `edge_probe <secs>` just listens (for a human pushing).

#[cfg(windows)]
fn main() {
    use foci_shell::edge_push::{EdgeConfig, EdgeMonitor, EdgePush};
    use std::time::{Duration, Instant};
    use windows::Win32::Foundation::POINT;
    use windows::Win32::UI::HiDpi::{
        DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2, SetProcessDpiAwarenessContext,
    };
    use windows::Win32::UI::Input::KeyboardAndMouse::{
        INPUT, INPUT_0, INPUT_MOUSE, MOUSEEVENTF_MOVE, MOUSEINPUT, SendInput,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        GetCursorPos, GetSystemMetrics, SM_CXSCREEN, SM_CYSCREEN, SetCursorPos,
    };

    unsafe {
        let _ = SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
    }
    let arg = std::env::args().nth(1).unwrap_or_else(|| "synth".into());
    let (w, h) = unsafe { (GetSystemMetrics(SM_CXSCREEN), GetSystemMetrics(SM_CYSCREEN)) };
    let m = EdgeMonitor {
        right: w,
        top: 0,
        bottom: h,
        band_center: h / 2,
        open_right: false,
    };
    let rx = foci_shell::win_input::listen();
    let mut det = EdgePush::new(EdgeConfig::default());
    std::thread::sleep(Duration::from_millis(200));

    let mut saved = POINT::default();
    if arg == "synth" {
        unsafe {
            let _ = GetCursorPos(&mut saved);
            let _ = SetCursorPos(w - 1, h / 2);
        }
        std::thread::spawn(|| {
            for _ in 0..30 {
                let mi = MOUSEINPUT {
                    dx: 6,
                    dy: 0,
                    dwFlags: MOUSEEVENTF_MOVE,
                    ..Default::default()
                };
                let input = INPUT {
                    r#type: INPUT_MOUSE,
                    Anonymous: INPUT_0 { mi },
                };
                unsafe { SendInput(&[input], size_of::<INPUT>() as i32) };
                std::thread::sleep(Duration::from_millis(10));
            }
        });
    }
    let secs = arg.parse().unwrap_or(2);
    let start = Instant::now();
    let (mut raws, mut sum, mut max_x) = (0, 0i64, 0);
    let mut revealed = None;
    while start.elapsed() < Duration::from_secs(secs) {
        let Ok(ev) = rx.recv_timeout(Duration::from_millis(100)) else {
            continue;
        };
        match ev {
            foci_shell::edge_push::EdgeInput::Raw { dx, .. } => {
                raws += 1;
                sum += i64::from(dx);
            }
            foci_shell::edge_push::EdgeInput::Cursor { x, .. } => max_x = max_x.max(x),
        }
        let t0 = Instant::now();
        if let Some(r) = det.feed(ev, &m)
            && revealed.is_none()
        {
            revealed = Some((start.elapsed().as_millis(), r, t0.elapsed().as_micros()));
        }
    }
    if arg == "synth" {
        unsafe {
            let _ = SetCursorPos(saved.x, saved.y);
        }
    }
    println!(
        "screen={w}x{h} raw_events={raws} sum_dx={sum} max_cursor_x={max_x} revealed={revealed:?}"
    );
}

#[cfg(not(windows))]
fn main() {}
