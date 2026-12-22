use super::*;

pub fn goals() -> Goals {
    toml::from_str(include_str!("../../../config/goals.toml"))
        .unwrap_or_else(|e| panic!("config/goals.toml: {e}"))
}

fn places() -> Places {
    toml::from_str(include_str!("../../../config/places.toml"))
        .unwrap_or_else(|e| panic!("config/places.toml: {e}"))
}

#[test]
fn goals_name_their_kind_of_work() {
    let g = goals();
    let kinds = |t: &str| g.work_names(&g.read(t));
    assert_eq!(kinds("Fix the login bug"), ["Coding"]);
    assert_eq!(kinds("Finish my history essay"), ["Writing", "Studying"]);
    assert_eq!(kinds("Answer my inbox"), ["Email"]);
    assert_eq!(kinds("study biology"), ["Studying"]);
    assert_eq!(kinds("Rust lifetimes"), ["Coding"]);
    assert_eq!(kinds("edit my YouTube video"), ["Video and audio"]);
    assert_eq!(kinds("do my taxes"), ["Money and paperwork"]);
    assert_eq!(kinds("edit the vlog"), ["Video and audio"]);
    assert_eq!(kinds("onboarding docs for new hires"), ["Writing"]);
    assert_eq!(kinds("Book the trip to Lisbon"), ["Travel"]);
    assert_eq!(kinds("Read my book"), ["Reading"]);
    assert!(kinds("Phoenix").is_empty());
    assert!(g.read("Focus").is_open() && g.read("").is_open());
    assert!(!g.read("Phoenix").is_open());
}

#[test]
fn a_goal_says_what_it_is_about_in_its_own_words() {
    let g = goals();
    let about = |t: &str| g.read(t).about().map(str::to_string).collect::<Vec<_>>();
    assert_eq!(about("Write the biology essay"), ["biology"]);
    assert_eq!(about("NCLEX prep"), ["nclex"]);
    assert_eq!(
        about("write unit tests for the parser"),
        ["unit tests", "parser"]
    );
    assert_eq!(
        about("figure out why checkout is slow"),
        ["checkout", "slow"]
    );
    assert_eq!(about("Review Anna's PR"), ["anna"]);
    assert!(about("Prepare slides for Monday").is_empty());
}

#[test]
fn a_title_is_about_the_goal_by_its_words_or_its_subject() {
    let g = goals();
    let youtube = words("youtube.com");
    let about = |goal: &str, title: &str| g.about(&g.read(goal), &words(title), &youtube);
    assert_eq!(
        about("study biology", "Biology in 10 minutes - YouTube"),
        Some(About::Word("biology".into()))
    );
    assert_eq!(
        about("study biology", "The Krebs cycle - YouTube"),
        Some(About::Subject("krebs".into()))
    );
    assert_eq!(
        about("Phoenix launch plan", "Phoenix kickoff"),
        Some(About::Word("phoenix".into()))
    );
    assert_eq!(about("study biology", "MrBeast - YouTube"), None);
    // The site's own name is on every page of it.
    assert_eq!(about("watch youtube lectures", "MrBeast - YouTube"), None);
    // "reacts" is not a form of the React in the goal.
    assert_eq!(about("build a React app", "Chef reacts to food"), None);
}

#[test]
fn goals_name_places_unless_only_in_passing() {
    let g = goals();
    let p = places();
    let named = |goal: &str, site: &str| g.read(goal).names(&p, &p.site(site));
    assert_eq!(named("Reply on LinkedIn", "linkedin.com"), Named::Yes);
    assert_eq!(
        named("edit my YouTube video", "youtube.com"),
        Named::InPassing
    );
    assert_eq!(named("write an essay", "youtube.com"), Named::No);
}

#[test]
fn corrections_carry_over_to_goals_that_are_alike() {
    let g = goals();
    let like = |a: &str, b: &str| g.read(a).is_like(&g.read(b));
    assert!(like("study biology", "Study Biology "));
    assert!(like("build a discord bot", "fix discord bot permissions"));
    assert!(like("study biology", "biology exam tomorrow"));
    assert!(like("study", "study for exams"));
    assert!(like("", "Focus"));
    assert!(!like("study biology", "write history essay"));
    assert!(!like("study", "study biology"));
    assert!(!like("reply to emails", "write code"));
}

#[test]
fn config_names_only_kinds_that_exist() {
    let g = goals();
    let p = places();
    for w in &g.works {
        for k in &w.places {
            assert!(p.kinds().iter().any(|x| &x.id == k), "{}: {k}?", w.id);
        }
    }
    for s in &g.subjects {
        if let Some(id) = &s.implies {
            assert!(g.works.iter().any(|w| &w.id == id), "implies {id}?");
        }
    }
}
