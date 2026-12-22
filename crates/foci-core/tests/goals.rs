//! How often the words alone get it right: everyday goals and windows
//! (tests/goals/*.yaml), judged with the shipped config and no AI.
//! `cargo test -p foci-core --test goals -- --nocapture` prints the misses.

use foci_core::{Classifier, Observed, WindowInfo};
use serde::Deserialize;
use std::sync::Arc;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Case {
    goal: String,
    #[serde(default)]
    work: Vec<String>,
    #[serde(default)]
    not: Vec<String>,
    #[serde(default)]
    wait: Vec<String>,
}

fn window(line: &str) -> WindowInfo {
    let parts: Vec<&str> = line.split(" | ").collect();
    let browser = parts[0] == "chrome";
    WindowInfo {
        app: format!("{}.exe", parts[0]),
        domain: browser.then(|| parts[1].to_string()),
        title: parts[if browser { 2 } else { 1 }..].join(" | "),
        ..WindowInfo::default()
    }
}

fn classifier() -> Classifier {
    let places = toml::from_str(include_str!("../../../config/places.toml"));
    let goals = toml::from_str(include_str!("../../../config/goals.toml"));
    Classifier::new(
        Arc::new(places.unwrap_or_else(|e| panic!("places.toml: {e}"))),
        Arc::new(goals.unwrap_or_else(|e| panic!("goals.toml: {e}"))),
    )
}

/// (right, all) over a file, printing what went wrong.
fn score(yaml: &str) -> (usize, usize) {
    use Observed::*;
    let mut c = classifier();
    let cases: Vec<Case> = serde_norway::from_str(yaml).unwrap_or_else(|e| panic!("{e}"));
    let (mut right, mut all) = (0, 0);
    for case in cases {
        c.set_goal(&case.goal);
        // An unknown place counts as work after a moment, so it is right as work.
        for (lines, want) in [
            (&case.work, &[OnTask, Unknown][..]),
            (&case.not, &[OffTask, Beside]),
            (&case.wait, &[Neutral]),
        ] {
            for line in lines {
                let v = c.classify(&window(line));
                all += 1;
                if want.contains(&v.label) {
                    right += 1;
                } else {
                    println!("{:?}: {line}\n    -> {:?}, {:?}", case.goal, v.label, v.why);
                }
            }
        }
    }
    (right, all)
}

/// The AI judge's own benchmark (bench/fixtures/judge.jsonl), without the AI.
fn judge_cases() -> (usize, usize) {
    #[derive(Deserialize)]
    struct Case {
        intent: String,
        app: String,
        domain: Option<String>,
        title: String,
        expect: Vec<String>,
    }
    let mut c = classifier();
    let (mut right, mut all) = (0, 0);
    for line in include_str!("../../../bench/fixtures/judge.jsonl").lines() {
        let case: Case = serde_json::from_str(line).unwrap_or_else(|e| panic!("{e}: {line}"));
        c.set_goal(&case.intent);
        let v = c.classify(&WindowInfo {
            app: case.app,
            title: case.title,
            domain: case.domain,
            ..WindowInfo::default()
        });
        let got = match v.label {
            Observed::OnTask | Observed::Unknown => "on_task",
            Observed::Neutral => "neutral",
            _ => "off_task",
        };
        all += 1;
        if case.expect.iter().any(|e| e == got) {
            right += 1;
        } else {
            println!("{line}\n    -> {:?}, {:?}", v.label, v.why);
        }
    }
    (right, all)
}

#[test]
fn most_windows_are_judged_right_without_ai() {
    for (name, (right, all), at_least) in [
        (
            "everyday",
            score(include_str!("../../../tests/goals/everyday.yaml")),
            98,
        ),
        (
            "varied",
            score(include_str!("../../../tests/goals/varied.yaml")),
            90,
        ),
        (
            "elsewhere",
            score(include_str!("../../../tests/goals/elsewhere.yaml")),
            95,
        ),
        ("judge benchmark", judge_cases(), 90),
    ] {
        println!("{name}: {right} of {all} right");
        assert!(
            right * 100 >= all * at_least,
            "{name}: only {right} of {all} right"
        );
    }
}
