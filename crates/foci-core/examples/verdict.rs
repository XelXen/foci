//! What foci says about windows for a goal, with the shipped config and no AI:
//! cargo run -p foci-core --example verdict -- "Ship the parser" "code | parser.rs - Visual Studio Code" "chrome | reddit.com | r/funny"

use foci_core::{Classifier, WindowInfo};
use std::sync::Arc;

fn main() {
    let places = toml::from_str(include_str!("../../../config/places.toml"));
    let goals = toml::from_str(include_str!("../../../config/goals.toml"));
    let mut classifier = Classifier::new(
        Arc::new(places.unwrap_or_else(|e| panic!("places.toml: {e}"))),
        Arc::new(goals.unwrap_or_else(|e| panic!("goals.toml: {e}"))),
    );
    let mut args = std::env::args().skip(1);
    let goal = args.next().unwrap_or_default();
    classifier.set_goal(&goal);
    let (kinds, about): (Vec<String>, Vec<&str>) = (
        classifier.goals().work_names(classifier.goal()),
        classifier.goal().about().collect(),
    );
    println!("{goal:?}\n    kinds of work: {kinds:?}, about: {about:?}");
    for line in args {
        let parts: Vec<&str> = line.split(" | ").collect();
        let site = parts.len() > 2;
        let v = classifier.classify(&WindowInfo {
            app: format!("{}.exe", parts[0]),
            domain: site.then(|| parts[1].to_string()),
            title: parts[if site { 2 } else { 1 }.min(parts.len())..].join(" | "),
            ..WindowInfo::default()
        });
        println!("{line}\n    -> {:?}, {:?}", v.label, v.why);
    }
}
