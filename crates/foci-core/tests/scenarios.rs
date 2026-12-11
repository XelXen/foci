//! Scenario runner: YAML activity timelines (tests/scenarios/*.yaml) → expected
//! D / phase / class at checkpoints. Failures print a sparkline trace.
//! Run one: `cargo test -p foci-core --test scenarios -- --nocapture` with
//! `FOCI_SCENARIO=<file stem>`.

use foci_core::{ActivityClass, FocusConfig, Observed, Phase, Tracker};
use serde::Deserialize;
use std::fmt::Write as _;
use std::path::PathBuf;

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct Scenario {
    name: String,
    #[allow(dead_code)]
    description: Option<String>,
    until: u64,
    events: Vec<Event>,
    expect: Vec<Expect>,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct Event {
    at: u64,
    obs: Option<Observed>,
    act: Option<Act>,
    minutes: Option<u32>,
    intent: Option<String>,
}

#[derive(Debug, Deserialize, Clone, Copy)]
#[serde(rename_all = "camelCase")]
enum Act {
    Start,
    Break,
    Resume,
    End,
    Correct,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct Expect {
    at: u64,
    d: Option<[f64; 2]>,
    phase: Option<Phase>,
    class: Option<ActivityClass>,
}

fn config() -> FocusConfig {
    let text = include_str!("../../../config/focus.toml");
    let cfg: FocusConfig =
        toml::from_str(text).unwrap_or_else(|e| panic!("config/focus.toml: {e}"));
    cfg.validate().unwrap_or_else(|e| panic!("{e}"));
    cfg
}

fn run(s: &Scenario) -> Result<(), String> {
    let mut t = Tracker::new(config(), 0);
    let mut trace = Vec::with_capacity(s.until as usize + 1);
    let mut failures = Vec::new();
    for sec in 0..=s.until {
        let at = sec * 1000;
        t.tick(at);
        for e in s.events.iter().filter(|e| e.at == sec) {
            match (e.act, e.obs) {
                (Some(Act::Start), _) => {
                    t.start_session(at, e.intent.clone().unwrap_or_default(), e.minutes)
                }
                (Some(Act::Break), _) => t.start_break(at, e.minutes),
                (Some(Act::Resume), _) => t.resume_work(at, e.minutes),
                (Some(Act::End), _) => drop(t.end_session(at)),
                (Some(Act::Correct), Some(o)) => t.correct(at, o),
                (None, Some(o)) => t.observe(at, o),
                other => return Err(format!("bad event at {sec}s: {other:?}")),
            }
        }
        let d = t.engine().d();
        trace.push(d);
        for x in s.expect.iter().filter(|x| x.at == sec) {
            if let Some([lo, hi]) = x.d
                && !(lo - 1e-9..=hi + 1e-9).contains(&d)
            {
                failures.push(format!("t={sec}s: D={d:.4} not in [{lo}, {hi}]"));
            }
            if let Some(p) = x.phase
                && t.phase() != p
            {
                failures.push(format!("t={sec}s: phase {:?} != {p:?}", t.phase()));
            }
            if let Some(c) = x.class
                && t.engine().class() != c
            {
                failures.push(format!("t={sec}s: class {:?} != {c:?}", t.engine().class()));
            }
        }
    }
    if failures.is_empty() {
        Ok(())
    } else {
        Err(format!("{}\n{}", failures.join("\n"), sparkline(&trace, s)))
    }
}

/// Compact trace: one char per bucket, checkpoints marked underneath.
fn sparkline(trace: &[f64], s: &Scenario) -> String {
    const BARS: [char; 9] = [' ', '▁', '▂', '▃', '▄', '▅', '▆', '▇', '█'];
    let width = 100usize;
    let bucket = trace.len().div_ceil(width).max(1);
    let mut line = String::new();
    let mut marks = String::new();
    for (i, chunk) in trace.chunks(bucket).enumerate() {
        let m = chunk.iter().copied().fold(0.0, f64::max);
        line.push(BARS[(m * 8.0).round() as usize]);
        let (a, b) = ((i * bucket) as u64, ((i + 1) * bucket) as u64);
        marks.push(if s.expect.iter().any(|x| x.at >= a && x.at < b) {
            '^'
        } else {
            ' '
        });
    }
    let mut out = String::new();
    let _ = writeln!(out, "  D |{line}|  ({}s per char, max per bucket)", bucket);
    let _ = writeln!(out, "    |{marks}|  ^ = checkpoint");
    out
}

#[test]
fn all_scenarios_pass() {
    let dir = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../tests/scenarios");
    let only = std::env::var("FOCI_SCENARIO").ok();
    let mut files: Vec<_> = std::fs::read_dir(&dir)
        .unwrap_or_else(|e| panic!("{}: {e}", dir.display()))
        .filter_map(Result::ok)
        .map(|e| e.path())
        .filter(|p| p.extension().is_some_and(|x| x == "yaml"))
        .filter(|p| {
            only.as_deref()
                .is_none_or(|o| p.file_stem().is_some_and(|s| s == o))
        })
        .collect();
    files.sort();
    assert!(
        only.is_some() || files.len() >= 25,
        "expected ≥ 25 scenarios, found {}",
        files.len()
    );
    let mut report = String::new();
    for f in &files {
        let text = std::fs::read_to_string(f).unwrap_or_default();
        let s: Scenario =
            serde_norway::from_str(&text).unwrap_or_else(|e| panic!("{}: {e}", f.display()));
        match run(&s) {
            Ok(()) => println!("ok   {}", s.name),
            Err(e) => {
                println!("FAIL {}", s.name);
                let _ = writeln!(report, "\n✗ {} ({})\n{e}", s.name, f.display());
            }
        }
    }
    assert!(report.is_empty(), "{report}");
}
