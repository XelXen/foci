use super::*;

pub fn places() -> Places {
    toml::from_str(include_str!("../../../config/places.toml"))
        .unwrap_or_else(|e| panic!("config/places.toml: {e}"))
}

fn at(app: &str, domain: Option<&str>, title: &str) -> (String, String, String) {
    let p = places();
    let place = p.place(&WindowInfo {
        app: app.into(),
        title: title.into(),
        domain: domain.map(Into::into),
        ..WindowInfo::default()
    });
    let kind = p.kind_of(&place).map_or("?", |k| k.id.as_str()).to_string();
    (place.key.unwrap_or_default(), place.name, kind)
}

fn site(host: &str) -> (String, String, String) {
    at("chrome.exe", Some(host), "")
}

fn is(got: (String, String, String), key: &str, name: &str, kind: &str) {
    assert_eq!(got, (key.into(), name.into(), kind.into()));
}

#[test]
fn sites_are_found_by_whole_labels_and_the_longest_match_wins() {
    is(site("old.reddit.com"), "reddit.com", "Reddit", "social");
    is(site("m.youtube.com"), "youtube.com", "YouTube", "video");
    is(
        site("music.youtube.com"),
        "music.youtube.com",
        "YouTube Music",
        "music",
    );
    is(site("mail.google.com"), "mail.google.com", "Gmail", "mail");
    is(site("google.co.in"), "google", "Google Search", "search");
    is(site("smile.amazon.co.uk"), "amazon", "Amazon", "shop");
    is(
        site("canvas.psu.edu"),
        "canvas.psu.edu",
        "canvas.psu.edu",
        "study",
    );
    // "x.com" is inside these names, but neither is X.
    is(site("dropbox.com"), "dropbox.com", "dropbox.com", "files");
    is(site("netflix.com"), "netflix.com", "Netflix", "video");
    is(site("x.com"), "x.com", "X", "social");
    is(site("acme.io"), "acme.io", "acme.io", "?");
}

#[test]
fn apps_are_known_by_name() {
    is(at("code.exe", None, "main.rs"), "code", "VS Code", "code");
    is(
        at("pycharm64.exe", None, ""),
        "pycharm64",
        "PyCharm",
        "code",
    );
    is(
        at("obsidian.exe", None, ""),
        "obsidian",
        "Obsidian",
        "write",
    );
    is(
        at("lockapp.exe", None, ""),
        "lockapp",
        "Lock screen",
        "lock",
    );
    is(at("acme_tool.exe", None, ""), "acme_tool", "Acme Tool", "?");
}

#[test]
fn hosted_apps_take_their_kind_from_the_title() {
    is(
        at("applicationframehost.exe", None, "Netflix"),
        "netflix",
        "Netflix",
        "video",
    );
    is(
        at("javaw.exe", None, "Minecraft 1.21.4"),
        "minecraft 1.21.4",
        "Minecraft 1.21.4",
        "games",
    );
    assert_eq!(at("applicationframehost.exe", None, "Clock").2, "system");
}

#[test]
fn a_game_nobody_listed_is_known_as_a_game() {
    let p = places();
    let kind = |app: &str, title: &str, game: bool| {
        let w = WindowInfo {
            app: app.into(),
            title: title.into(),
            game,
            ..WindowInfo::default()
        };
        p.kind_of(&p.place(&w)).map_or("?", |k| k.id.as_str())
    };
    assert_eq!(kind("moonfall.exe", "Moonfall", true), "unlisted-game");
    assert_eq!(kind("moonfall.exe", "Moonfall", false), "?");
    // What foci knows by name stays what it is: Blender is sold on Steam too.
    assert_eq!(kind("blender.exe", "scene.blend - Blender", true), "design");
    assert_eq!(kind("javaw.exe", "Minecraft 1.21", true), "games");
    assert_eq!(kind("javaw.exe", "Moonfall", true), "unlisted-game");
}

#[test]
fn what_a_game_shop_sells_need_not_be_a_game() {
    let p = places();
    for (app, name, kind) in [
        ("rpgmz.exe", "RPG Maker", "code"),
        ("aseprite.exe", "Aseprite", "design"),
        ("3dcoatgl64.exe", "3DCoat", "design"),
        ("substance painter.exe", "Substance Painter", "design"),
        ("vtube studio.exe", "VTube Studio", "media"),
        ("synthesia.exe", "Synthesia", "study"),
        ("ui32.exe", "Wallpaper Engine", "system"),
        // Company while you work, so the glow waits.
        ("spiritcity-win64-shipping.exe", "Spirit City", "music"),
        ("virtual cottage.exe", "Virtual Cottage", "music"),
    ] {
        let place = p.place(&WindowInfo {
            app: app.into(),
            title: name.into(),
            game: true,
            ..WindowInfo::default()
        });
        let found = p.kind_of(&place).map_or("?", |k| k.id.as_str());
        assert_eq!((place.name.as_str(), found), (name, kind), "{app}");
    }
}

#[test]
fn a_browser_without_a_readable_address_is_named_by_its_title() {
    let chrome = |t: &str| at("chrome.exe", None, t);
    is(
        chrome("Rust lifetimes - YouTube - Google Chrome"),
        "youtube.com",
        "YouTube",
        "video",
    );
    is(
        at(
            "msedge.exe",
            None,
            "Essay - Google Docs - Personal - Microsoft\u{200b} Edge",
        ),
        "docs.google.com",
        "Google Docs",
        "write",
    );
    is(
        chrome("What is Pin? : r/rust - Google Chrome"),
        "reddit.com",
        "Reddit",
        "social",
    );
    is(
        chrome("Amazon.com: standing desk - Google Chrome"),
        "amazon",
        "Amazon",
        "shop",
    );
    is(chrome("New Tab - Google Chrome"), "", "New tab", "meet");
    is(
        chrome("Quarterly numbers - Google Chrome"),
        "",
        "Chrome",
        "?",
    );
}

#[test]
fn a_goal_names_a_place_by_the_names_people_use() {
    let p = places();
    let named = |host: &str, goal: &str| p.named_in(&p.site(host), &words(goal)).is_some();
    assert!(named("linkedin.com", "Reply on LinkedIn"));
    assert!(named("mail.google.com", "clean up gmail"));
    assert!(named("x.com", "write twitter thread"));
    assert!(!named("target.com", "hit my target"));
    assert!(!named("mail.google.com", "google calendar"));
}

#[test]
fn every_pattern_belongs_to_one_kind() {
    let file: File = toml::from_str(include_str!("../../../config/places.toml"))
        .unwrap_or_else(|e| panic!("{e}"));
    let mut seen = HashMap::new();
    for k in &file.kind {
        for p in k
            .apps
            .iter()
            .map(|a| format!("app {a}"))
            .chain(k.sites.iter().map(|s| format!("site {s}")))
        {
            if let Some(other) = seen.insert(p.clone(), &k.id) {
                panic!("{p} is both {other} and {}", k.id);
            }
        }
    }
    for (name, site) in &file.titles {
        assert!(
            file.kind.iter().any(|k| k.sites.contains(site)),
            "{name} = {site} has no kind"
        );
    }
}

#[test]
fn a_stored_key_still_tells_its_kind() {
    let p = places();
    let kind = |key: &str| p.kind_of_key(key).map(|k| k.id.clone());
    assert_eq!(kind("youtube.com").as_deref(), Some("video"));
    assert_eq!(kind("code").as_deref(), Some("code"));
    assert_eq!(kind("some-tool"), None);
    assert!(p.call_apps().any(|a| a == "zoom") && p.call_apps().all(|a| a != "chrome"));
}

#[test]
fn a_private_window_is_known_by_the_sensor_or_by_its_title() {
    let p = places();
    let window = |app: &str, title: &str, private| WindowInfo {
        app: app.into(),
        title: title.into(),
        private,
        ..WindowInfo::default()
    };
    let says = |app: &str, title: &str| p.is_private(&window(app, title, false));
    assert!(says(
        "firefox.exe",
        "Symptoms \u{2014} Mozilla Firefox Private Browsing"
    ));
    assert!(says(
        "firefox.exe",
        "Symptome \u{2014} Mozilla Firefox Privater Modus"
    ));
    assert!(says(
        "msedge.exe",
        "Symptoms - [InPrivate] - Microsoft\u{200b} Edge"
    ));
    // Chrome's title says nothing; its sensor does.
    assert!(!says("chrome.exe", "Symptoms - Google Chrome"));
    assert!(p.is_private(&window("chrome.exe", "Symptoms - Google Chrome", true)));
    // Reading about it is not doing it.
    assert!(!says(
        "firefox.exe",
        "How private browsing works \u{2014} Mozilla Firefox"
    ));
    assert!(!says("winword.exe", "Private browsing"));
}
