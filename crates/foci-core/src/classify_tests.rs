use super::*;
use Observed::*;

fn classifier() -> Classifier {
    let places = toml::from_str(include_str!("../../../config/places.toml"));
    let goals = toml::from_str(include_str!("../../../config/goals.toml"));
    Classifier::new(
        Arc::new(places.unwrap_or_else(|e| panic!("{e}"))),
        Arc::new(goals.unwrap_or_else(|e| panic!("{e}"))),
    )
}

fn web(site: &str, title: &str) -> WindowInfo {
    WindowInfo {
        app: "chrome.exe".into(),
        title: title.into(),
        domain: Some(site.into()),
        ..WindowInfo::default()
    }
}

fn app(exe: &str, title: &str) -> WindowInfo {
    WindowInfo {
        app: exe.into(),
        title: title.into(),
        ..WindowInfo::default()
    }
}

/// The label each window gets under one goal.
fn check(goal: &str, cases: &[(WindowInfo, Observed)]) {
    let mut c = classifier();
    c.set_goal(goal);
    for (w, want) in cases {
        let v = c.classify(w);
        assert_eq!(v.label, *want, "{goal:?}: {w:?} -> {v:?}");
    }
}

#[test]
fn what_is_open_in_an_app_matters_not_only_the_app() {
    let essay = || app("winword.exe", "Biology essay.docx - Word");
    let spec = || app("winword.exe", "Login flow.docx - Word");
    let history = || web("docs.google.com", "Order history - Google Docs");
    let war = || web("wikipedia.org", "World War II - Wikipedia");
    check(
        "fix the login bug",
        &[
            (essay(), Beside),
            (war(), Beside),
            (spec(), OnTask),
            (history(), OnTask),
        ],
    );
    check(
        "write the biology essay",
        &[(essay(), OnTask), (spec(), OnTask), (war(), Beside)],
    );
    check(
        "study for my history exam",
        &[(essay(), Beside), (war(), OnTask)],
    );
    // A blog post can be about anything, so nobody can say that it is not this.
    check("write my blog post", &[(essay(), OnTask), (war(), OnTask)]);
}

#[test]
fn the_same_place_is_work_for_one_goal_and_not_for_another() {
    let gmail = || web("mail.google.com", "Inbox (3) - Gmail");
    let code = || app("code.exe", "main.rs - api - Visual Studio Code");
    let figma = || app("figma.exe", "Onboarding - Figma");
    let linkedin = || web("linkedin.com", "Feed | LinkedIn");
    check(
        "reply to emails",
        &[(gmail(), OnTask), (code(), Beside), (linkedin(), OffTask)],
    );
    check(
        "write my history essay",
        &[(gmail(), Beside), (code(), Beside), (figma(), Beside)],
    );
    check("fix the login bug", &[(code(), OnTask), (gmail(), Beside)]);
    check(
        "design the app icon",
        &[(figma(), OnTask), (code(), Beside)],
    );
    check(
        "apply to internships",
        &[(linkedin(), OnTask), (gmail(), OnTask)],
    );
    check(
        "do my taxes",
        &[
            (web("irs.gov", "Forms"), OnTask),
            (gmail(), OnTask),
            (code(), Beside),
        ],
    );
}

#[test]
fn a_video_is_judged_by_its_title() {
    let yt = |t: &str| web("youtube.com", &format!("{t} - YouTube"));
    check(
        "study biology",
        &[
            (yt("Photosynthesis: Crash Course Biology #8"), OnTask),
            (yt("The Krebs cycle in 4 minutes"), OnTask),
            (yt("Lecture 12"), OnTask),
            (yt("Calculus 1 full course"), Beside),
            (yt("I Survived 100 Days In A Bunker"), OffTask),
            (yt("Chef reacts to biology memes"), OffTask),
            (yt("lofi hip hop radio - beats to relax/study to"), Neutral),
            (web("khanacademy.org", "Cells"), OnTask),
        ],
    );
    check(
        "write my history essay",
        &[
            (yt("The French Revolution explained"), OnTask),
            (yt("How to write a thesis statement"), OnTask),
            (yt("How to cook pasta"), Beside),
            (yt("lifetimes in Rust"), OffTask),
        ],
    );
    check(
        "Learn Rust lifetimes",
        &[
            (yt("Rust Lifetimes Explained"), OnTask),
            (yt("JavaScript closures in 100 seconds"), OnTask),
            (yt("Rust gameplay, solo base raiding"), OffTask),
        ],
    );
    check(
        "edit my YouTube video",
        &[
            (
                web("studio.youtube.com", "Channel content - YouTube Studio"),
                OnTask,
            ),
            (app("adobe premiere pro.exe", "vlog 12"), OnTask),
            (yt("How to color grade in Premiere"), OnTask),
            (yt("Home"), Beside),
            (yt("Chef reacts to street food"), Beside),
        ],
    );
}

#[test]
fn a_goal_can_name_the_place_or_ask_for_fun() {
    let reddit = || web("reddit.com", "r/all");
    check("post on Reddit", &[(reddit(), OnTask)]);
    check("play chess", &[(web("chess.com", "Play"), OnTask)]);
    check(
        "social media campaign",
        &[(web("instagram.com", "Instagram"), OnTask)],
    );
    check(
        "fix bluetooth",
        &[(web("reddit.com", "Bluetooth keeps dropping"), OnTask)],
    );
    check("fix bluetooth", &[(reddit(), OffTask)]);
    check(
        "Phoenix proposal",
        &[
            (web("mail.google.com", "Re: Phoenix budget - Gmail"), OnTask),
            (web("phoenix.dev", "Welcome"), OnTask),
        ],
    );
}

#[test]
fn homework_may_need_any_tool_until_the_subject_is_known() {
    let code = || app("code.exe", "hw3.py - Visual Studio Code");
    check("CS101 homework", &[(code(), OnTask)]);
    check("biology homework", &[(code(), Beside)]);
    check("python homework", &[(code(), OnTask)]);
    check(
        "write blog post",
        &[(
            app("code.exe", "launch.md - blog - Visual Studio Code"),
            OnTask,
        )],
    );
}

#[test]
fn without_a_goal_only_the_usual_lures_drift() {
    for goal in ["", "Focus", "deep work session"] {
        check(
            goal,
            &[
                (app("code.exe", "main.rs"), OnTask),
                (app("winword.exe", "Doc1"), OnTask),
                (web("mail.google.com", "Inbox"), Neutral),
                (web("reddit.com", "r/all"), OffTask),
                (app("spotify.exe", "Song"), Neutral),
                (app("explorer.exe", "Downloads"), Neutral),
                (app("lockapp.exe", ""), Away),
                (app("mystery.exe", "x"), Unknown),
            ],
        );
    }
}

#[test]
fn only_what_words_cannot_settle_goes_to_the_judge() {
    let mut c = classifier();
    c.set_goal("write my history essay");
    let ask = |w: WindowInfo| c.classify(&w).ask;
    assert!(ask(web("youtube.com", "A walk through Vienna - YouTube")));
    assert!(ask(web("acme.io", "Welcome")));
    assert!(ask(app("mystery.exe", "x")));
    // Settled by the words, or nobody's business.
    assert!(!ask(web("youtube.com", "French history - YouTube")));
    assert!(!ask(web("mail.google.com", "Your bank statement - Gmail")));
    assert!(!ask(app("whatsapp.exe", "Mum")));
    assert!(!ask(app("code.exe", "main.rs")));
}

#[test]
fn a_correction_holds_for_goals_like_this_one() {
    let mut c = classifier();
    let discord = app("discord.exe", "#general");
    c.set_goal("study biology");
    assert_eq!(c.classify(&discord).label, OffTask);
    c.learn(Correction {
        place: "discord".into(),
        goal: Some("study biology".into()),
        label: OnTask,
    });
    let said = c.classify(&discord);
    assert_eq!(
        (said.label, said.why),
        (OnTask, Why::YouSaid { always: false })
    );
    c.set_goal("biology exam");
    assert_eq!(c.classify(&discord).label, OnTask);
    c.set_goal("write code");
    assert_eq!(c.classify(&discord).label, OffTask);

    c.learn(Correction {
        place: "discord".into(),
        goal: None,
        label: OnTask,
    });
    assert_eq!(c.classify(&discord).why, Why::YouSaid { always: true });
    c.learn(Correction {
        place: "discord".into(),
        goal: Some("write code".into()),
        label: OffTask,
    });
    assert_eq!(
        c.classify(&discord).label,
        OffTask,
        "this goal beats always"
    );
    c.forget("discord", Some("write code"));
    assert_eq!(c.classify(&discord).label, OnTask);
    assert_eq!(c.corrections().count(), 2);
}

#[test]
fn corrections_hold_for_the_whole_site_in_every_browser() {
    let mut c = classifier();
    c.learn(Correction {
        place: "old.reddit.com".into(),
        goal: None,
        label: OnTask,
    });
    let edge = WindowInfo {
        app: "msedge.exe".into(),
        ..web("reddit.com", "r/rust")
    };
    assert_eq!(c.classify(&edge).label, OnTask);
}

#[test]
fn an_answer_holds_until_the_goal_changes_and_a_correction_beats_it() {
    let mut c = classifier();
    c.set_goal("write my history essay");
    let page = web("youtube.com", "A walk through Vienna - YouTube");
    c.remember(Signature::of(&page), Verdict::judged(OnTask));
    assert_eq!(c.classify(&page), Verdict::judged(OnTask));
    c.learn(Correction {
        place: "youtube.com".into(),
        goal: Some("write my history essay".into()),
        label: OffTask,
    });
    assert_eq!(c.classify(&page).label, OffTask);
    c.forget("youtube.com", Some("write my history essay"));
    c.set_goal("study maths");
    assert_ne!(c.classify(&page).why, Why::Judged);
}

#[test]
fn titles_normalize_stably() {
    assert_eq!(
        normalize_title("(3) Inbox - Gmail - Google Chrome"),
        "inbox gmail"
    );
    assert_eq!(
        normalize_title("auth.rs - api - Visual Studio Code"),
        "auth api"
    );
}

#[test]
fn a_call_freezes_the_glow_whatever_the_goal() {
    let mut c = classifier();
    c.set_goal("write my history essay");
    let on_call = |w: WindowInfo| WindowInfo { on_call: true, ..w };
    for w in [
        app("discord.exe", "general - Discord"),
        app("ms-teams.exe", "Anna - Microsoft Teams"),
        web("some-webinar.example", "Live"),
    ] {
        let v = c.classify(&on_call(w));
        assert_eq!((v.label, v.why), (Neutral, Why::Call));
    }
    // A game with voice chat is still a game.
    let game = c.classify(&on_call(app("valorant.exe", "VALORANT")));
    assert_eq!(game.label, OffTask);
}

#[test]
fn a_game_foci_never_heard_of_is_judged_like_any_game() {
    let mut c = classifier();
    let game = WindowInfo {
        game: true,
        ..app("moonfall.exe", "Moonfall")
    };
    for (goal, label) in [
        ("write my history essay", OffTask),
        ("fix the login bug", OffTask),
        // For somebody who makes games it is probably their own.
        ("playtest the new level", OnTask),
        ("fix the jump bug in my game", OnTask),
        ("game night", OnTask),
    ] {
        c.set_goal(goal);
        assert_eq!(c.classify(&game).label, label, "{goal}");
    }
}
