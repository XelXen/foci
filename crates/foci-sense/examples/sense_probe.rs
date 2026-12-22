//! What the sensor sees, with timings (ADR 0004).
//! Usage: cargo run -p foci-sense --release --example sense_probe -- <seconds>
//! With `signals` as second argument it prints the signs of presence instead.
//! Titles are truncated to 24 chars; never paste raw output with full titles anywhere.

#[cfg(windows)]
fn main() {
    use foci_sense::{Sensor, windows::WindowsSensor};
    use std::time::{Duration, Instant};

    let secs: u64 = std::env::args()
        .nth(1)
        .and_then(|s| s.parse().ok())
        .unwrap_or(30);
    if std::env::args().nth(2).as_deref() == Some("signals") {
        return signals(secs);
    }
    let rx = WindowsSensor::default().subscribe();
    let deadline = Instant::now() + Duration::from_secs(secs);
    let (mut hook, mut resolve, mut url) = (Vec::new(), Vec::new(), Vec::new());
    while let Some(left) = deadline.checked_duration_since(Instant::now()) {
        let Ok(s) = rx.recv_timeout(left) else { break };
        let t = s.timing;
        hook.push(t.hook_latency_ms as f64);
        resolve.push(t.resolve_us as f64 / 1000.0);
        if t.url_us > 0 {
            url.push(t.url_us as f64 / 1000.0);
        }
        let desc = match &s.event.kind {
            foci_sense::ActivityKind::Foreground { window }
            | foci_sense::ActivityKind::TitleChanged { window } => {
                let title: String = window.title.chars().take(24).collect();
                let private = if window.private { " | private" } else { "" };
                format!(
                    "{} | {title:<24} | {:?}{private}",
                    window.app, window.domain
                )
            }
            other => format!("{other:?}"),
        };
        println!(
            "{:>7}ms hook={:>3}ms resolve={:>6.2}ms url={:>7.2}ms  {desc}",
            s.event.at,
            t.hook_latency_ms,
            t.resolve_us as f64 / 1000.0,
            t.url_us as f64 / 1000.0
        );
    }
    for (name, v) in [
        ("hook latency ms", &mut hook),
        ("resolve ms", &mut resolve),
        ("url read ms", &mut url),
    ] {
        println!("{name}: {}", summary(v));
    }
}

/// What a missing key press could be explained by, once a second.
#[cfg(windows)]
fn signals(secs: u64) {
    use foci_sense::signals::{Speakers, microphone_users, screen_kept_on};
    use std::time::{Duration, Instant};
    // SAFETY: COM for this thread only.
    let _ = unsafe {
        windows::Win32::System::Com::CoInitializeEx(
            None,
            windows::Win32::System::Com::COINIT_APARTMENTTHREADED,
        )
    };
    let speakers = Speakers::new();
    for _ in 0..secs {
        let t = Instant::now();
        let screen = screen_kept_on();
        let sound = speakers.as_ref().is_some_and(Speakers::playing);
        let mic = microphone_users();
        println!(
            "screen kept on: {screen:<5}  sound: {sound:<5}  microphone: {mic:?}  ({:.1} ms)",
            t.elapsed().as_secs_f64() * 1000.0
        );
        std::thread::sleep(Duration::from_secs(1));
    }
}

#[cfg(windows)]
fn summary(v: &mut [f64]) -> String {
    if v.is_empty() {
        return "n=0".into();
    }
    v.sort_by(f64::total_cmp);
    let p = |q: f64| v[((v.len() - 1) as f64 * q).round() as usize];
    format!(
        "n={} p50={:.2} p95={:.2} max={:.2}",
        v.len(),
        p(0.5),
        p(0.95),
        v[v.len() - 1]
    )
}

#[cfg(not(windows))]
fn main() {
    eprintln!("sense_probe is Windows-only for now");
}
