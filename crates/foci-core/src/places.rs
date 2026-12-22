//! Places: what an app or a site is (config/places.toml). Whether a place is work
//! depends on the goal, which `classify` weighs.

use crate::activity::{WindowInfo, is_browser};
use crate::words::{Pattern, any, patterns, words};
use serde::Deserialize;
use std::collections::{BTreeMap, HashMap, HashSet};

/// What a kind of place means when the goal says nothing about it.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Stance {
    /// Always counts: search, reading, files.
    Helper,
    /// Counts, unless the goal is clearly another kind of work.
    Tool,
    /// Beside the goal: email, chat.
    Contact,
    /// Freezes the glow: system windows, calls, music.
    Calm,
    /// Drifting, unless the page is about the goal.
    Lure,
    /// The lock screen: nobody is there.
    Lock,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Kind {
    pub id: String,
    pub name: String,
    pub stance: Stance,
    /// One site holds everything, so the title (or the AI) decides.
    #[serde(default)]
    pub mixed: bool,
    /// People call each other here.
    #[serde(default)]
    pub calls: bool,
    /// Never named in statistics.
    #[serde(default)]
    pub private: bool,
    /// Whatever is open here is somebody's schoolwork.
    #[serde(default)]
    pub schoolwork: bool,
    #[serde(default)]
    apps: Vec<String>,
    #[serde(default)]
    sites: Vec<String>,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct File {
    hosts: HashSet<String>,
    ambiguous: HashSet<String>,
    private_windows: Vec<String>,
    game_folders: Vec<String>,
    kind: Vec<Kind>,
    titles: BTreeMap<String, String>,
    names: BTreeMap<String, String>,
}

/// One app or site, as people know it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Place {
    /// What corrections and statistics are filed under: "youtube.com", "code".
    /// `None` for a browser page whose site is unknown, or private.
    pub key: Option<String>,
    pub name: String,
    kind: Option<usize>,
}

impl Place {
    /// What a private window is, as far as anyone is told.
    pub fn private() -> Self {
        Self {
            key: None,
            name: "Private window".into(),
            kind: None,
        }
    }
}

#[derive(Debug, Default)]
pub struct Places {
    kinds: Vec<Kind>,
    hosts: HashSet<String>,
    ambiguous: HashSet<String>,
    private_windows: Vec<Pattern>,
    game_folders: Vec<String>,
    /// The kind of a game that is in none of the tables.
    unlisted_game: Option<usize>,
    apps: Table<usize>,
    app_names: Table<String>,
    sites: HashMap<String, usize>,
    /// Lowercase title ending → site.
    titles: HashMap<String, String>,
    /// Site → the names people use for it, shortest first.
    site_names: HashMap<String, Vec<String>>,
}

/// Exe names: whole ones, and beginnings ("pycharm*"), longest first.
#[derive(Debug)]
struct Table<T> {
    whole: HashMap<String, T>,
    starts: Vec<(String, T)>,
}

impl<T> Default for Table<T> {
    fn default() -> Self {
        Self {
            whole: HashMap::new(),
            starts: Vec::new(),
        }
    }
}

impl<T> Table<T> {
    fn add(&mut self, pattern: &str, value: T) {
        match pattern.strip_suffix('*') {
            Some(start) => {
                self.starts.push((start.to_string(), value));
                self.starts.sort_by_key(|(s, _)| std::cmp::Reverse(s.len()));
            }
            None => {
                self.whole.insert(pattern.to_string(), value);
            }
        }
    }

    fn get(&self, exe: &str) -> Option<&T> {
        self.whole.get(exe).or_else(|| {
            self.starts
                .iter()
                .find(|(s, _)| exe.starts_with(s.as_str()))
                .map(|(_, v)| v)
        })
    }
}

/// Titles a browser shows when no page is open.
const BLANK: &[&str] = &[
    "",
    "new tab",
    "new incognito tab",
    "new private tab",
    "new inprivate tab",
    "start page",
    "speed dial",
    "about:blank",
    "untitled",
];

impl Places {
    /// Build the lookup tables from the parsed config (`toml::from_str::<Places>`).
    fn from_file(f: File) -> Self {
        let mut p = Self {
            hosts: f.hosts,
            ambiguous: f.ambiguous,
            private_windows: patterns(&f.private_windows),
            game_folders: f.game_folders,
            unlisted_game: f.kind.iter().position(|k| k.id == "unlisted-game"),
            ..Default::default()
        };
        for (i, k) in f.kind.iter().enumerate() {
            k.apps.iter().for_each(|a| p.apps.add(a, i));
            for s in &k.sites {
                p.sites.insert(s.clone(), i);
            }
        }
        for (name, site) in f.titles {
            let key = site.trim_end_matches('.').to_string();
            p.titles.insert(name.to_lowercase(), site);
            let names = p.site_names.entry(key).or_default();
            names.push(name);
            names.sort_by_key(|n| (n.chars().count(), n.clone()));
        }
        for (exe, name) in f.names {
            p.app_names.add(&exe, name);
        }
        p.kinds = f.kind;
        p
    }

    pub fn kinds(&self) -> &[Kind] {
        &self.kinds
    }

    pub fn kind_of(&self, place: &Place) -> Option<&Kind> {
        place.kind.and_then(|i| self.kinds.get(i))
    }

    pub fn place(&self, w: &WindowInfo) -> Place {
        let exe = w.app.trim_end_matches(".exe");
        if is_browser(&w.app) {
            return match (&w.domain, self.site_in_title(&w.title)) {
                (Some(host), _) => self.site(host),
                (None, Some(site)) => self.site(&site),
                (None, None) if BLANK.contains(&page_title(&w.title).as_str()) => Place {
                    key: None,
                    name: "New tab".into(),
                    kind: self.kinds.iter().position(|k| k.stance == Stance::Calm),
                },
                (None, None) => Place {
                    key: None,
                    name: self.app_name(exe),
                    kind: None,
                },
            };
        }
        if self.hosts.contains(exe)
            && let Some(guest) = self.app_in_title(&w.title)
        {
            return guest;
        }
        let game = self.unlisted_game.filter(|_| w.game);
        Place {
            key: Some(exe.to_string()),
            name: self.app_name(exe),
            kind: self.apps.get(exe).copied().or(game),
        }
    }

    /// A private (incognito) browser window: the sensor says so, or its title does,
    /// at the end ("… — Mozilla Firefox Private Browsing", "… - [InPrivate] - Edge").
    pub fn is_private(&self, w: &WindowInfo) -> bool {
        let marked = |part: &String| any(&self.private_windows, &words(part));
        let parts = segments(&w.title);
        let mut end = parts.iter().rev();
        w.private
            || (is_browser(&w.app)
                && (end.next().is_some_and(marked)
                    || end.next().is_some_and(|p| p.starts_with('[') && marked(p))))
    }

    /// A host name, filed under the site it belongs to (old.reddit.com → reddit.com).
    pub fn site(&self, host: &str) -> Place {
        let mut rest = Some(host);
        while let Some(h) = rest {
            let next = h.split_once('.');
            let any_ending = next.map(|(label, _)| format!("{label}."));
            for (pattern, key) in [
                (Some(h.to_string()), h),
                (any_ending, next.map_or(h, |(label, _)| label)),
                (Some(format!(".{h}")), host),
            ] {
                if let Some(&kind) = pattern.as_deref().and_then(|p| self.sites.get(p)) {
                    return self.named_site(key, host, Some(kind));
                }
            }
            rest = next.map(|(_, tail)| tail);
        }
        self.named_site(host, host, None)
    }

    fn named_site(&self, key: &str, host: &str, kind: Option<usize>) -> Place {
        let name = self.site_names.get(key).and_then(|n| n.first());
        Place {
            key: Some(key.to_string()),
            name: name.cloned().unwrap_or_else(|| host.to_string()),
            kind,
        }
    }

    /// A stored key looked up again, so that later tables still find it.
    pub fn canonical(&self, key: &str) -> String {
        let key = key.trim_end_matches(".exe");
        if key.contains('.') && !self.site_names.contains_key(key) {
            self.site(key).key.unwrap_or_else(|| key.to_string())
        } else {
            key.to_string()
        }
    }

    /// The kind a stored key belongs to.
    pub fn kind_of_key(&self, key: &str) -> Option<&Kind> {
        let place = self.site(key);
        let kind = place.kind.or_else(|| self.apps.get(key).copied())?;
        self.kinds.get(kind)
    }

    /// Apps people call each other in, as exe names.
    pub fn call_apps(&self) -> impl Iterator<Item = &str> {
        let kinds = self.kinds.iter().filter(|k| k.calls);
        kinds.flat_map(|k| k.apps.iter().map(String::as_str))
    }

    /// Folders that shops install games in, as part of a path: "steamapps/common".
    pub fn game_folders(&self) -> &[String] {
        &self.game_folders
    }

    /// The name of a stored key.
    pub fn name_of(&self, key: &str) -> String {
        match self.site_names.get(key).and_then(|n| n.first()) {
            Some(name) => name.clone(),
            None if key.contains('.') => key.to_string(),
            None => self.app_name(key),
        }
    }

    fn app_name(&self, exe: &str) -> String {
        if let Some(n) = self.app_names.get(exe) {
            return n.clone();
        }
        let mut out = String::with_capacity(exe.len());
        let mut start = true;
        for c in exe.replace(['_', '-'], " ").chars() {
            if start {
                out.extend(c.to_uppercase());
            } else {
                out.push(c);
            }
            start = c == ' ';
        }
        out
    }

    /// What a goal may call this place, its shortest name first. Not names that are
    /// also everyday words.
    pub fn names<'a>(&'a self, place: &'a Place) -> impl Iterator<Item = &'a str> {
        let key = place.key.as_deref();
        let label = key
            .filter(|k| k.matches('.').count() < 2)
            .and_then(|k| k.split('.').next());
        let known = key
            .and_then(|k| self.site_names.get(k))
            .into_iter()
            .flatten();
        let own = key.map(|_| place.name.as_str());
        (known.map(String::as_str).chain(own).chain(label))
            .filter(|n| n.chars().count() >= 3)
            .filter(|n| !self.ambiguous.contains(&n.to_lowercase()))
    }

    /// Does the goal name this place ("reply on LinkedIn", "Discord bot")?
    /// Returns the words of the goal that do.
    pub fn named_in(&self, place: &Place, goal: &[String]) -> Option<std::ops::Range<usize>> {
        self.names(place).find_map(|n| Pattern::new(n).find(goal))
    }

    /// The site a browser title ends with ("Rust lifetimes - YouTube - Google Chrome").
    fn site_in_title(&self, title: &str) -> Option<String> {
        let parts = segments(title);
        if parts.iter().any(|p| p.starts_with("r/")) {
            return Some("reddit.com".into());
        }
        let ending = parts.iter().rev().take(4);
        ending
            .chain(parts.first())
            .find_map(|p| self.titles.get(p))
            .map(|s| s.trim_end_matches('.').to_string())
            .map(|s| {
                if s.contains('.') {
                    s
                } else {
                    format!("{s}.com")
                }
            })
    }

    /// The app a hosted window belongs to ("Minecraft 1.21" in javaw.exe).
    fn app_in_title(&self, title: &str) -> Option<Place> {
        segments(title).into_iter().rev().find_map(|part| {
            let exe = self
                .app_names
                .whole
                .iter()
                .find(|(_, name)| name.to_lowercase() == part)
                .map_or(part, |(exe, _)| exe.clone());
            let kind = *self.apps.get(&exe)?;
            Some(Place {
                name: self.app_name(&exe),
                key: Some(exe),
                kind: Some(kind),
            })
        })
    }
}

impl<'de> Deserialize<'de> for Places {
    fn deserialize<D: serde::Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        File::deserialize(d).map(Self::from_file)
    }
}

/// The parts of a window title, lowercase: "Inbox (3) - me - Gmail".
fn segments(title: &str) -> Vec<String> {
    let mut parts = vec![title.replace('\u{200b}', "")];
    for sep in [" - ", " – ", " — ", " | ", " · ", " • ", " / ", ": "] {
        parts = parts
            .iter()
            .flat_map(|p| p.split(sep).map(str::to_string))
            .collect();
    }
    parts.into_iter().map(|p| p.trim().to_lowercase()).collect()
}

/// A browser title without the browser's own part.
fn page_title(title: &str) -> String {
    const OWN: &[&str] = &[
        "chrome", "edge", "firefox", "brave", "opera", "vivaldi", "arc", "browsing",
    ];
    let mut parts = segments(title);
    while parts.len() > 1
        && parts
            .last()
            .is_some_and(|p| words(p).last().is_some_and(|w| OWN.contains(&w.as_str())))
    {
        parts.pop();
    }
    parts.join(" - ")
}

#[cfg(test)]
#[path = "places_tests.rs"]
mod tests;
