//! Classification pipeline (PLAN.md §1.4), fast to slow; the first confident answer
//! wins: user rules, then the session cache, then priors weighted by intent, then
//! the AI judge (async, outside the core). Pure: judge answers come back through
//! `remember`.

use crate::activity::WindowInfo;
use crate::engine::Observed;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

/// `app + domain + normalized title tokens`: what one judgement is cached against.
#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize, Deserialize, PartialOrd, Ord)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct Signature(pub String);

impl Signature {
    pub fn of(w: &WindowInfo) -> Self {
        let tokens = normalize_title(&w.title);
        Self(format!(
            "{}|{}|{}",
            w.app,
            w.domain.as_deref().unwrap_or(""),
            tokens
        ))
    }

    /// The app+domain part, used for user rules (titles change too often).
    pub fn scope(w: &WindowInfo) -> String {
        match &w.domain {
            Some(d) => format!("{}|{d}", w.app),
            None => w.app.clone(),
        }
    }
}

/// Lowercase alphabetic tokens of length ≥ 3, minus noise, first 6 in order.
/// Strips counters ("(3) Inbox"), numbers and the trailing app name.
pub fn normalize_title(title: &str) -> String {
    const NOISE: &[&str] = &[
        "google",
        "chrome",
        "microsoft",
        "edge",
        "mozilla",
        "firefox",
        "visual",
        "studio",
        "code",
        "and",
        "more",
        "pages",
        "page",
        "the",
        "profile",
    ];
    title
        .split(|c: char| !c.is_alphabetic())
        .map(str::to_lowercase)
        .filter(|t| t.chars().count() >= 3 && !NOISE.contains(&t.as_str()))
        .take(6)
        .collect::<Vec<_>>()
        .join(" ")
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
#[serde(rename_all = "camelCase")]
pub enum Source {
    Rule,
    Cache,
    Prior,
    Judge,
    Fallback,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
#[serde(rename_all = "camelCase")]
pub struct Verdict {
    pub label: Observed,
    pub confidence: f32,
    pub source: Source,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Category {
    Work,
    Reference,
    Communication,
    Social,
    Video,
    Games,
    Shopping,
    News,
    System,
}

/// A curated prior: substring match on app or domain → category.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Prior {
    pub pattern: String,
    pub category: Category,
}

/// Priors table shipped with the app (`config/priors.json` overrides it).
pub fn default_priors() -> Vec<Prior> {
    let p = |pattern: &str, category| Prior {
        pattern: pattern.into(),
        category,
    };
    use Category::*;
    vec![
        p("code.exe", Work),
        p("devenv.exe", Work),
        p("idea64.exe", Work),
        p("pycharm", Work),
        p("rider64", Work),
        p("windowsterminal.exe", Work),
        p("powershell", Work),
        p("cmd.exe", Work),
        p("wezterm", Work),
        p("alacritty", Work),
        p("cursor.exe", Work),
        p("zed.exe", Work),
        p("sublime_text", Work),
        p("notepad++", Work),
        p("obsidian.exe", Work),
        p("winword.exe", Work),
        p("excel.exe", Work),
        p("powerpnt.exe", Work),
        p("onenote", Work),
        p("figma", Work),
        p("github.com", Work),
        p("gitlab.com", Work),
        p("docs.rs", Reference),
        p("stackoverflow.com", Reference),
        p("developer.mozilla.org", Reference),
        p("docs.google.com", Work),
        p("notion.so", Work),
        p("linear.app", Work),
        p("wikipedia.org", Reference),
        p("chatgpt.com", Reference),
        p("claude.ai", Reference),
        p("arxiv.org", Reference),
        p("slack.exe", Communication),
        p("teams", Communication),
        p("outlook", Communication),
        p("mail.google.com", Communication),
        p("discord", Social),
        p("twitter.com", Social),
        p("x.com", Social),
        p("reddit.com", Social),
        p("facebook.com", Social),
        p("instagram.com", Social),
        p("tiktok.com", Social),
        p("linkedin.com", Social),
        p("bsky.app", Social),
        p("youtube.com", Video),
        p("netflix.com", Video),
        p("twitch.tv", Video),
        p("primevideo", Video),
        p("disneyplus", Video),
        p("steam", Games),
        p("epicgames", Games),
        p("riotclient", Games),
        p("minecraft", Games),
        p("amazon.", Shopping),
        p("ebay.", Shopping),
        p("aliexpress", Shopping),
        p("news.ycombinator.com", News),
        p("cnn.com", News),
        p("bbc.", News),
        p("nytimes.com", News),
        p("explorer.exe", System),
        p("searchhost.exe", System),
        p("shellexperiencehost", System),
        p("lockapp", System),
        p("foci", System),
        p("zoom.exe", System),
        p("taskmgr.exe", System),
        p("systemsettings", System),
    ]
}

/// Domain patterns match whole labels, so "x.com" is not found inside
/// "netflix.com". Other patterns are a substring of the app or the domain.
fn matches(pattern: &str, app: &str, domain: &str) -> bool {
    if !pattern.contains('.') || pattern.ends_with(".exe") {
        app.contains(pattern) || domain.contains(pattern)
    } else if pattern.ends_with('.') {
        // "amazon." covers amazon.com, amazon.de and smile.amazon.co.uk.
        domain.starts_with(pattern) || domain.contains(&format!(".{pattern}"))
    } else {
        domain
            .strip_suffix(pattern)
            .is_some_and(|sub| sub.is_empty() || sub.ends_with('.'))
    }
}

/// Words in the intent that make an otherwise off-task category plausible.
fn intent_redeems(intent: &str, category: Category, title: &str) -> bool {
    let intent = intent.to_lowercase();
    let title = title.to_lowercase();
    let shared = intent
        .split(|c: char| !c.is_alphanumeric())
        .filter(|w| w.len() >= 4)
        .any(|w| title.contains(w));
    match category {
        Category::Video => {
            shared
                || ["tutorial", "lecture", "course", "talk", "learn"]
                    .iter()
                    .any(|k| title.contains(k))
        }
        Category::Social | Category::News | Category::Shopping => shared,
        _ => false,
    }
}

#[derive(Debug, Clone, Default)]
pub struct Classifier {
    priors: Vec<Prior>,
    /// scope → label, from one-tap corrections.
    rules: HashMap<String, Observed>,
    /// signature → verdict, cleared per session.
    cache: HashMap<Signature, Verdict>,
    intent: String,
}

impl Classifier {
    pub fn new(priors: Vec<Prior>) -> Self {
        Self {
            priors,
            ..Default::default()
        }
    }

    pub fn set_intent(&mut self, intent: &str) {
        self.intent = intent.to_string();
        self.cache.clear();
    }

    pub fn add_rule(&mut self, scope: String, label: Observed) {
        self.rules.insert(scope, label);
    }

    pub fn rules(&self) -> impl Iterator<Item = (&String, &Observed)> {
        self.rules.iter()
    }

    /// Store an answer (judge or correction) for this session.
    pub fn remember(&mut self, sig: Signature, v: Verdict) {
        self.cache.insert(sig, v);
    }

    /// Fast path. `None` means "ask the judge" (the engine treats the wait as Unknown).
    pub fn classify(&self, w: &WindowInfo) -> Option<Verdict> {
        if let Some(label) = self
            .rules
            .get(&Signature::scope(w))
            .or_else(|| self.rules.get(&w.app))
        {
            return Some(Verdict {
                label: *label,
                confidence: 1.0,
                source: Source::Rule,
            });
        }
        if let Some(v) = self.cache.get(&Signature::of(w)) {
            return Some(Verdict {
                source: Source::Cache,
                ..*v
            });
        }
        let domain = w.domain.as_deref().unwrap_or("");
        let category = self
            .priors
            .iter()
            .find(|p| matches(&p.pattern, &w.app, domain))
            .map(|p| p.category)?;
        let (label, confidence) = match category {
            Category::Work | Category::Reference => (Observed::OnTask, 0.8),
            Category::System => (Observed::Neutral, 0.9),
            Category::Communication => (Observed::Neutral, 0.6),
            c if intent_redeems(&self.intent, c, &w.title) => return None, // ambiguous: ask the judge
            Category::Games => (Observed::OffTask, 0.9),
            _ => (Observed::OffTask, 0.75),
        };
        Some(Verdict {
            label,
            confidence,
            source: Source::Prior,
        })
    }

    /// When no judge is available: priors, else benefit of the doubt.
    pub fn classify_offline(&self, w: &WindowInfo) -> Verdict {
        self.classify(w).unwrap_or(Verdict {
            label: Observed::OnTask,
            confidence: 0.5,
            source: Source::Fallback,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn win(app: &str, domain: Option<&str>, title: &str) -> WindowInfo {
        WindowInfo {
            app: app.into(),
            domain: domain.map(Into::into),
            title: title.into(),
        }
    }

    #[test]
    fn priors_cover_the_obvious() {
        let c = Classifier::new(default_priors());
        assert_eq!(
            c.classify(&win("code.exe", None, "main.rs"))
                .map(|v| v.label),
            Some(Observed::OnTask)
        );
        assert_eq!(
            c.classify(&win("chrome.exe", Some("reddit.com"), "r/all"))
                .map(|v| v.label),
            Some(Observed::OffTask)
        );
        assert_eq!(
            c.classify(&win("explorer.exe", None, "Downloads"))
                .map(|v| v.label),
            Some(Observed::Neutral)
        );
        assert_eq!(c.classify(&win("someapp.exe", None, "x")), None);
    }

    #[test]
    fn domains_match_whole_labels() {
        let c = Classifier::new(default_priors());
        let on = |domain: &str| {
            c.classify(&win("chrome.exe", Some(domain), "t"))
                .map(|v| v.label)
        };
        // "x.com" is inside all of these names, but none of them is X.
        assert_eq!(on("dropbox.com"), None);
        assert_eq!(on("netflix.com"), Some(Observed::OffTask));
        assert_eq!(on("x.com"), Some(Observed::OffTask));
        assert_eq!(on("old.reddit.com"), Some(Observed::OffTask));
        assert_eq!(on("en.wikipedia.org"), Some(Observed::OnTask));
        assert_eq!(on("amazon.co.uk"), Some(Observed::OffTask));
        assert_eq!(on("notbbc.co.uk"), None);
    }

    #[test]
    fn intent_makes_a_tutorial_ambiguous_not_off_task() {
        let mut c = Classifier::new(default_priors());
        c.set_intent("Learn Rust lifetimes");
        assert_eq!(
            c.classify(&win(
                "chrome.exe",
                Some("youtube.com"),
                "Rust Lifetimes Explained - YouTube"
            )),
            None
        );
        assert_eq!(
            c.classify(&win(
                "chrome.exe",
                Some("youtube.com"),
                "lofi beats - YouTube"
            ))
            .map(|v| v.label),
            Some(Observed::OffTask)
        );
    }

    #[test]
    fn rules_beat_everything_and_cache_beats_priors() {
        let mut c = Classifier::new(default_priors());
        let yt = win("chrome.exe", Some("youtube.com"), "Conference talk");
        c.remember(
            Signature::of(&yt),
            Verdict {
                label: Observed::OnTask,
                confidence: 0.9,
                source: Source::Judge,
            },
        );
        assert_eq!(c.classify(&yt).map(|v| v.source), Some(Source::Cache));
        c.add_rule(Signature::scope(&yt), Observed::OffTask);
        assert_eq!(
            c.classify(&yt).map(|v| (v.label, v.source)),
            Some((Observed::OffTask, Source::Rule))
        );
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
}
