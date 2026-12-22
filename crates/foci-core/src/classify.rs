//! Is the window in front work? The goal decides (ADR 0010): what you said about
//! the place for a goal like this one, then what the goal says about the place,
//! then what the title says, and last what the place usually is. Everything here
//! runs on this PC; the AI judge only gets the cases marked `ask`, and answers
//! through [`Classifier::remember`].

use crate::activity::{WindowInfo, is_browser};
use crate::engine::Observed;
use crate::goal::{About, Goal, Goals, Named};
use crate::places::{Place, Places, Stance};
use crate::words::words;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::Arc;

/// `app + domain + normalized title words`: what one judgement is kept for.
#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize, Deserialize, PartialOrd, Ord)]
pub struct Signature(pub String);

impl Signature {
    pub fn of(w: &WindowInfo) -> Self {
        Self(format!(
            "{}|{}|{}",
            w.app,
            w.domain.as_deref().unwrap_or(""),
            normalize_title(&w.title)
        ))
    }
}

/// Words of ≥ 3 letters, minus noise, first 6 in order. Strips counters
/// ("(3) Inbox"), numbers and the trailing app name.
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

/// Why foci judged a window the way it did, for the person to read.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
#[serde(rename_all = "camelCase", tag = "type")]
pub enum Why {
    /// You said so, for this goal or for every goal.
    YouSaid { always: bool },
    /// The goal is this kind of work.
    Fits,
    /// The goal names the place.
    Named,
    /// The title is about the goal.
    About { word: String },
    /// A lesson, and the goal is about learning or making.
    Lesson,
    /// Search, reading, files: always fine.
    Helps,
    /// A work tool, and the goal does not say otherwise.
    Tool,
    /// Work, but not this goal's: a few minutes are free.
    Beside,
    /// The kind of place that pulls people away.
    Lure,
    /// Windows, music: the glow waits.
    Calm,
    /// On a call: the glow waits.
    Call,
    /// foci does not know it; it counts unless you say no.
    New,
    /// The AI judged the title.
    Judged,
    /// The lock screen.
    Locked,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
#[serde(rename_all = "camelCase")]
pub struct Verdict {
    pub label: Observed,
    pub why: Why,
    /// The words are not enough to be sure: the AI judge may know better.
    pub ask: bool,
}

impl Verdict {
    fn new(label: Observed, why: Why) -> Self {
        let ask = false;
        Self { label, why, ask }
    }

    fn unsure(label: Observed, why: Why) -> Self {
        let ask = true;
        Self { label, why, ask }
    }

    /// The AI judge's answer.
    pub fn judged(label: Observed) -> Self {
        Self::new(label, Why::Judged)
    }
}

/// "It's work" / "Not work", for goals like `goal` or (`None`) for every goal.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Correction {
    /// A place key ([`Place::key`]).
    pub place: String,
    pub goal: Option<String>,
    pub label: Observed,
}

struct Rule {
    of: Correction,
    goal: Option<Goal>,
}

pub struct Classifier {
    places: Arc<Places>,
    goals: Arc<Goals>,
    goal: Goal,
    /// Oldest first.
    rules: Vec<Rule>,
    /// Answers for this session: the judge's, and corrections of unnamed pages.
    said: HashMap<Signature, Verdict>,
}

impl Classifier {
    pub fn new(places: Arc<Places>, goals: Arc<Goals>) -> Self {
        Self {
            places,
            goals,
            goal: Goal::default(),
            rules: Vec::new(),
            said: HashMap::new(),
        }
    }

    pub fn places(&self) -> &Places {
        &self.places
    }

    pub fn goals(&self) -> &Goals {
        &self.goals
    }

    pub fn goal(&self) -> &Goal {
        &self.goal
    }

    /// A new session: read its goal and forget the last one's answers.
    pub fn set_goal(&mut self, text: &str) {
        self.goal = self.goals.read(text);
        self.said.clear();
    }

    /// Learn a correction. A newer one for the same place and goal replaces the old.
    pub fn learn(&mut self, mut c: Correction) {
        c.place = self.places.canonical(&c.place);
        self.forget(&c.place, c.goal.as_deref());
        let goal = c.goal.as_deref().map(|t| self.goals.read(t));
        self.rules.push(Rule { of: c, goal });
    }

    pub fn forget(&mut self, place: &str, goal: Option<&str>) {
        self.rules
            .retain(|r| r.of.place != place || r.of.goal.as_deref() != goal);
    }

    pub fn corrections(&self) -> impl Iterator<Item = &Correction> {
        self.rules.iter().map(|r| &r.of)
    }

    /// Keep an answer for this session.
    pub fn remember(&mut self, sig: Signature, v: Verdict) {
        self.said.insert(sig, v);
    }

    pub fn classify(&self, w: &WindowInfo) -> Verdict {
        let place = self.places.place(w);
        if let Some(v) = self.you_said(&place) {
            return v;
        }
        if let Some(v) = self.said.get(&Signature::of(w)) {
            return v.clone();
        }
        self.weigh(&place, w)
    }

    /// The newest correction for a goal like this one, else the one for every goal.
    fn you_said(&self, place: &Place) -> Option<Verdict> {
        let key = place.key.as_deref()?;
        let mine = || self.rules.iter().rev().filter(|r| r.of.place == key);
        let here = mine().find(|r| r.goal.as_ref().is_some_and(|g| g.is_like(&self.goal)));
        let rule = here.or_else(|| mine().find(|r| r.goal.is_none()))?;
        let always = rule.goal.is_none();
        Some(Verdict::new(rule.of.label, Why::YouSaid { always }))
    }

    /// What the goal, the title and the kind of place say.
    fn weigh(&self, place: &Place, w: &WindowInfo) -> Verdict {
        use Observed::{Away, Beside, Neutral, OffTask, OnTask};
        let (goals, goal) = (&self.goals, &self.goal);
        let title = words(&w.title);
        let site = words(w.domain.as_deref().unwrap_or(&place.name));
        let Some(kind) = self.places.kind_of(place) else {
            return if w.on_call {
                Verdict::new(Neutral, Why::Call)
            } else {
                self.weigh_unknown(title, site, is_browser(&w.app))
            };
        };
        let mut own_name = words(&place.name);
        own_name.extend(site);
        if matches!(kind.stance, Stance::Tool | Stance::Helper | Stance::Contact) {
            let says: Vec<String> = title
                .iter()
                .filter(|t| !own_name.contains(t))
                .cloned()
                .collect();
            if goals.is_elsewhere(goal, kind, &says) {
                return Verdict::unsure(Beside, Why::Beside);
            }
        }
        if goals.fits(goal, kind, place, &title) {
            return Verdict::new(OnTask, Why::Fits);
        }
        if kind.calls && (w.on_call || goals.is_call(&title)) {
            return Verdict::new(Neutral, Why::Call);
        }
        let fun = goals.is_leisure(goal, &title);
        let about = goals.about(goal, &title, &own_name).filter(|_| !fun);
        let named = goal.names(&self.places, place);
        match kind.stance {
            Stance::Lock => Verdict::new(Away, Why::Locked),
            // Neither, unless it is what the goal is about: "sort my downloads".
            Stance::Calm => match goals.about(goal, &title, &[]) {
                Some(About::Word(word)) => Verdict::new(OnTask, Why::About { word }),
                _ => Verdict::new(Neutral, Why::Calm),
            },
            Stance::Helper => Verdict::new(OnTask, Why::Helps),
            Stance::Tool if goals.is_broad(goal) => Verdict::new(OnTask, Why::Tool),
            // Without a goal nobody can say that email is not it.
            Stance::Contact if goal.is_open() => Verdict::new(Neutral, Why::Calm),
            Stance::Tool | Stance::Contact => match about {
                _ if named == Named::Yes => Verdict::new(OnTask, Why::Named),
                Some(About::Word(word)) => Verdict::new(OnTask, Why::About { word }),
                Some(About::Subject(word)) if kind.stance == Stance::Tool => {
                    Verdict::new(OnTask, Why::About { word })
                }
                _ => Verdict::new(Beside, Why::Beside),
            },
            Stance::Lure => {
                let lesson = kind.mixed && !fun && goals.teaches(&title);
                let helps = lesson && goals.helps_by_teaching(goal, &title);
                let v = match about {
                    _ if named == Named::Yes && !fun => Verdict::new(OnTask, Why::Named),
                    _ if kind.mixed && !fun && goals.is_calm(&title) => {
                        Verdict::new(Neutral, Why::Calm)
                    }
                    Some(About::Word(word)) => Verdict::new(OnTask, Why::About { word }),
                    Some(About::Subject(word)) => Verdict::unsure(OnTask, Why::About { word }),
                    None if helps => Verdict::unsure(OnTask, Why::Lesson),
                    None if named != Named::No || lesson => Verdict::unsure(Beside, Why::Beside),
                    None if fun => Verdict::new(OffTask, Why::Lure),
                    None => Verdict::unsure(OffTask, Why::Lure),
                };
                Verdict {
                    ask: v.ask && kind.mixed,
                    ..v
                }
            }
        }
    }

    /// A place foci does not know counts, unless the title says it is for fun.
    /// The site's own name can be the subject here: acme.com for "Acme proposal".
    fn weigh_unknown(&self, mut title: Vec<String>, site: Vec<String>, browser: bool) -> Verdict {
        let fun = browser && self.goals.is_leisure(&self.goal, &title);
        title.extend(site);
        match self.goals.about(&self.goal, &title, &[]) {
            Some(About::Word(word)) => Verdict::new(Observed::OnTask, Why::About { word }),
            _ if fun => Verdict::unsure(Observed::Beside, Why::Lure),
            Some(About::Subject(word)) => Verdict::unsure(Observed::OnTask, Why::About { word }),
            None => Verdict::unsure(Observed::Unknown, Why::New),
        }
    }
}

#[cfg(test)]
#[path = "classify_tests.rs"]
mod tests;
