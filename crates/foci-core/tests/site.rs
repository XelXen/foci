//! The website shows how the same windows count for different goals (site/goals.js).
//! Those answers are the classifier's own.

use foci_core::{Classifier, Observed, WindowInfo};
use serde::Deserialize;
use std::sync::Arc;

#[derive(Deserialize)]
struct Page {
    windows: Vec<Window>,
    goals: Vec<Said>,
}

#[derive(Deserialize)]
struct Window {
    app: Option<String>,
    site: Option<String>,
    title: String,
}

#[derive(Deserialize)]
struct Said {
    goal: String,
    says: String,
}

#[test]
fn the_website_says_what_the_classifier_says() {
    let js = include_str!("../../../site/goals.js");
    let json = js.split_once("window.FociGoals =").map(|(_, rest)| rest);
    let json = json.unwrap_or_default().trim().trim_end_matches(';');
    let page: Page = serde_json::from_str(json).unwrap_or_else(|e| panic!("site/goals.js: {e}"));
    let places = toml::from_str(include_str!("../../../config/places.toml"));
    let goals = toml::from_str(include_str!("../../../config/goals.toml"));
    let mut c = Classifier::new(
        Arc::new(places.unwrap_or_else(|e| panic!("places.toml: {e}"))),
        Arc::new(goals.unwrap_or_else(|e| panic!("goals.toml: {e}"))),
    );
    for said in &page.goals {
        c.set_goal(&said.goal);
        let label = |w: &Window| {
            let seen = c.classify(&WindowInfo {
                app: format!("{}.exe", w.app.as_deref().unwrap_or("chrome")),
                title: w.title.clone(),
                domain: w.site.clone(),
                ..WindowInfo::default()
            });
            match seen.label {
                Observed::OnTask => 'w',
                Observed::Beside => 'b',
                Observed::OffTask => 'x',
                _ => '?',
            }
        };
        let says: String = page.windows.iter().map(label).collect();
        assert_eq!(says, said.says, "{}", said.goal);
    }
    assert!(page.goals.len() > 1, "nothing to compare");
}
