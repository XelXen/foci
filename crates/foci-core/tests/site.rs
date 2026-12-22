//! The website lets visitors try their own goals (site/js/judge.js): the rules of `goal`
//! and `classify` again, in JavaScript. This writes what it needs from the config, and
//! what the classifier itself says, which scripts/judge.test.mjs holds the page to.
//! After a change: `FOCI_WRITE=1 cargo test -p foci-core --test site`.

use foci_core::places::{Places, Stance};
use foci_core::{Classifier, Observed, WindowInfo};
use serde::Deserialize;
use serde_json::{Value, json};
use std::sync::Arc;

const PLACES: &str = include_str!("../../../config/places.toml");
const GOALS: &str = include_str!("../../../config/goals.toml");

#[derive(Deserialize)]
struct Page {
    goals: Vec<String>,
    windows: Vec<Shown>,
}

#[derive(Deserialize)]
struct Shown {
    app: Option<String>,
    site: Option<String>,
    title: String,
}

impl Shown {
    fn window(&self) -> WindowInfo {
        WindowInfo {
            app: format!("{}.exe", self.app.as_deref().unwrap_or("chrome")),
            title: self.title.clone(),
            domain: self.site.clone(),
            ..WindowInfo::default()
        }
    }
}

fn page() -> Page {
    serde_json::from_str(include_str!("../../../site/js/windows.json"))
        .unwrap_or_else(|e| panic!("site/js/windows.json: {e}"))
}

fn places() -> Places {
    toml::from_str(PLACES).unwrap_or_else(|e| panic!("places.toml: {e}"))
}

/// The page's own goals, and every goal the other tests know.
fn goals() -> Vec<String> {
    #[derive(Deserialize)]
    struct Case {
        goal: String,
    }
    let mut all = page().goals;
    for yaml in [
        include_str!("../../../tests/goals/everyday.yaml"),
        include_str!("../../../tests/goals/varied.yaml"),
        include_str!("../../../tests/goals/elsewhere.yaml"),
    ] {
        let cases: Vec<Case> = serde_norway::from_str(yaml).unwrap_or_else(|e| panic!("{e}"));
        all.extend(cases.into_iter().map(|c| c.goal));
    }
    all.extend(
        [
            "",
            "Focus",
            "slack",
            "Gmail replies, then YouTube",
            "c++ & c#",
        ]
        .map(String::from),
    );
    all
}

/// Compare a file with what it should be, or write it.
fn check(path: &str, want: &Value) {
    let file = format!("{}/../../{path}", env!("CARGO_MANIFEST_DIR"));
    let text = format!("{want}\n");
    if std::env::var_os("FOCI_WRITE").is_some() {
        std::fs::write(&file, text).unwrap_or_else(|e| panic!("{path}: {e}"));
        return;
    }
    let is = std::fs::read_to_string(&file).unwrap_or_default();
    assert!(
        is.replace('\r', "") == text,
        "{path} is stale: FOCI_WRITE=1 cargo test -p foci-core --test site"
    );
}

#[test]
fn the_page_has_the_vocabulary_of_the_app() {
    let places = places();
    let mut words: Value = toml::from_str(GOALS).unwrap_or_else(|e| panic!("goals.toml: {e}"));
    let kinds: Vec<Value> = (page().windows.iter())
        .map(|w| {
            let place = places.place(&w.window());
            let kind = places
                .kind_of(&place)
                .unwrap_or_else(|| panic!("the page cannot show an unknown place: {}", w.title));
            let stance = match kind.stance {
                Stance::Helper => "helper",
                Stance::Tool => "tool",
                Stance::Contact => "contact",
                Stance::Calm => "calm",
                Stance::Lure => "lure",
                Stance::Lock => "lock",
            };
            json!({
                "key": place.key, "name": place.name, "names": places.names(&place).collect::<Vec<_>>(),
                "kind": kind.id, "stance": stance, "mixed": kind.mixed, "calls": kind.calls, "schoolwork": kind.schoolwork,
            })
        })
        .collect();
    words["places"] = json!(kinds);
    check("site/js/goals.json", &words);
}

#[test]
fn what_the_classifier_says_about_the_page() {
    let goals_file = toml::from_str(GOALS).unwrap_or_else(|e| panic!("goals.toml: {e}"));
    let mut c = Classifier::new(Arc::new(places()), Arc::new(goals_file));
    let windows: Vec<WindowInfo> = page().windows.iter().map(Shown::window).collect();
    let says: Vec<Value> = goals()
        .into_iter()
        .map(|goal| {
            c.set_goal(&goal);
            let kinds = c.goals().work_names(c.goal());
            let about: Vec<&str> = c.goal().about().collect();
            let labels: String = (windows.iter())
                .map(|w| match c.classify(w).label {
                    Observed::OnTask => 'w',
                    Observed::Beside => 'b',
                    Observed::OffTask => 'x',
                    Observed::Neutral => 'n',
                    _ => '?',
                })
                .collect();
            let why: Vec<Value> = (windows.iter())
                .map(|w| serde_json::to_value(c.classify(w).why).unwrap_or_default())
                .collect();
            json!({ "goal": goal, "says": labels, "why": why, "kinds": kinds, "about": about })
        })
        .collect();
    check("tests/goals/site.json", &json!(says));
}
