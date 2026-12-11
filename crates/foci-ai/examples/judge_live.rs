//! Live check of the judge against a real endpoint (NIM by default).
//! `NVIDIA_API_KEY=... cargo run -p foci-ai --example judge_live`

use foci_ai::*;
use std::time::Instant;

fn main() {
    let file =
        RoutingFile::parse(include_str!("../../../config/model-routing.json")).unwrap_or_default();
    let routing = file.provider("nim");
    let key = std::env::var("NVIDIA_API_KEY").ok();
    if key.is_none() {
        eprintln!("NVIDIA_API_KEY not set");
        std::process::exit(2);
    }
    let only = std::env::var("MODEL").ok();
    let mut routing = routing;
    if let Some(m) = only.clone() {
        routing.judge = vec![m];
    }
    println!("judge models: {:?}", routing.judge);
    let transport = HttpTransport::new().unwrap_or_else(|e| panic!("{e}"));
    let router = Router::new(
        Endpoint {
            base_url: routing.base_url.clone(),
            key,
        },
        routing,
        Box::new(transport),
    );
    let cases = [
        (
            "Fix the login bug",
            "chrome.exe",
            Some("stackoverflow.com"),
            "OAuth token refresh returns 401",
            "on_task",
        ),
        (
            "Fix the login bug",
            "chrome.exe",
            Some("amazon.com"),
            "Amazon.com: running shoes",
            "off_task",
        ),
        (
            "Write the quarterly report",
            "chrome.exe",
            Some("news.ycombinator.com"),
            "Hacker News",
            "off_task",
        ),
        (
            "Study for the biology exam",
            "chrome.exe",
            Some("khanacademy.org"),
            "Cell respiration | Khan Academy",
            "on_task",
        ),
        (
            "Write the quarterly report",
            "chrome.exe",
            Some("youtube.com"),
            "lofi beats to study to",
            "on_task|neutral|off_task",
        ),
        (
            "Learn Rust lifetimes",
            "chrome.exe",
            Some("youtube.com"),
            "Rust lifetimes explained - Jon Gjengset",
            "on_task",
        ),
        (
            "Fix the login bug",
            "chrome.exe",
            Some("instagram.com"),
            "Instagram",
            "off_task",
        ),
        (
            "Fix the login bug",
            "slack.exe",
            None,
            "#backend - Slack",
            "neutral|on_task",
        ),
    ];
    for (intent, app, domain, title, expect) in cases {
        let input = JudgeInput {
            intent: intent.into(),
            app: app.into(),
            domain: domain.map(Into::into),
            title: title.into(),
        };
        let t0 = Instant::now();
        let reply = router.chat(Role::Judge, &judge_messages(&input, true), 40);
        let ms = t0.elapsed().as_millis();
        let verdict = reply.as_ref().ok().and_then(|t| parse_verdict(t));
        println!(
            "{ms:>5} ms  {:<28} expect {expect:<24} got {verdict:?}{}",
            format!("{intent} / {}", domain.unwrap_or(app))
                .chars()
                .take(28)
                .collect::<String>(),
            if reply.is_err() {
                format!("  err {reply:?}")
            } else {
                String::new()
            }
        );
    }
    let s = router.chat(
        Role::Summary,
        &summary_messages("Fix the login bug", 48, 0.12, 1),
        60,
    );
    println!("summary: {:?}", s.map(|t| clean_summary(&t)));
}
