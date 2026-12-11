//! Prints the brightness behind where the glow sits (right edge, middle) once
//! a second for N seconds, plus the time each sample takes. One number only.
fn main() {
    #[cfg(windows)]
    {
        use windows::Win32::UI::WindowsAndMessaging::{GetSystemMetrics, SM_CXSCREEN, SM_CYSCREEN};
        let secs: u32 = std::env::args()
            .nth(1)
            .and_then(|s| s.parse().ok())
            .unwrap_or(3);
        // SAFETY: no preconditions.
        let (w, h) = unsafe { (GetSystemMetrics(SM_CXSCREEN), GetSystemMetrics(SM_CYSCREEN)) };
        for _ in 0..secs {
            let t = std::time::Instant::now();
            let l = foci_shell::ink::sample(w - 132, h / 2 - 260, 132, 520);
            println!(
                "luminance {l:?} in {:.2} ms",
                t.elapsed().as_secs_f64() * 1000.0
            );
            std::thread::sleep(std::time::Duration::from_secs(1));
        }
    }
}
