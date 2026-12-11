//! Spike 3 probe: prints sensed events with timings and summarises latency.
//! Usage: cargo run -p foci-sense --release --example sense_probe -- <seconds>
//! Titles are truncated to 24 chars; never paste raw output with full titles anywhere.

#[cfg(windows)]
fn main() {
    use foci_sense::{Sensor, windows::WindowsSensor};
    use std::time::{Duration, Instant};

    let secs: u64 = std::env::args()
        .nth(1)
        .and_then(|s| s.parse().ok())
        .unwrap_or(30);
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
                format!("{} | {:<24} | {:?}", window.app, title, window.domain)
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
