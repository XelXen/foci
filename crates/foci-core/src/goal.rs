//! What a goal is about (config/goals.toml): the kind of work it names, its
//! subject, and whether a window title is about it.

use crate::places::{Kind, Place, Places, Stance};
use crate::words::{Pattern, any, patterns, same_word, words};
use serde::Deserialize;
use std::collections::HashSet;

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct File {
    ignore: HashSet<String>,
    titles: TitleWords,
    goal: Vec<WorkFile>,
    subject: Vec<SubjectFile>,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct TitleWords {
    teaching: Vec<String>,
    leisure: Vec<String>,
    call: Vec<String>,
    calm: Vec<String>,
    schoolwork: Vec<String>,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct WorkFile {
    id: String,
    name: String,
    doing: Vec<String>,
    #[serde(default)]
    about: Vec<String>,
    work: Vec<String>,
    #[serde(default)]
    also: HashSet<String>,
    #[serde(default)]
    shows: Vec<String>,
    #[serde(default)]
    learns: bool,
    #[serde(default)]
    broad: bool,
    #[serde(default)]
    narrow: bool,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct SubjectFile {
    #[allow(dead_code)] // only there to read the file by
    id: String,
    implies: Option<String>,
    #[serde(default)]
    apart: bool,
    words: Vec<String>,
}

/// One kind of work: coding, studying, answering email.
#[derive(Debug)]
struct Work {
    id: String,
    name: String,
    /// Words that name the activity, and whether a page can be about them.
    doing: Vec<(Pattern, bool)>,
    /// Kinds of places, its own first.
    places: Vec<String>,
    also: HashSet<String>,
    shows: Vec<Pattern>,
    learns: bool,
    broad: bool,
    narrow: bool,
}

#[derive(Debug)]
struct Subject {
    implies: Option<String>,
    apart: bool,
    words: Vec<Pattern>,
}

/// The vocabulary goals are read with.
#[derive(Debug, Default)]
pub struct Goals {
    ignore: HashSet<String>,
    teaching: Vec<Pattern>,
    leisure: Vec<Pattern>,
    call: Vec<Pattern>,
    calm: Vec<Pattern>,
    schoolwork: Vec<Pattern>,
    works: Vec<Work>,
    subjects: Vec<Subject>,
}

/// A word the goal has of its own, the kind a page can be about.
#[derive(Debug, Clone, PartialEq, Eq)]
enum Own {
    Word(String),
    /// Names the activity, matched the way the config spells it ("color grading").
    Activity(Pattern, String),
    /// From a subject's vocabulary ("Kubernetes").
    Subject(Pattern, String),
}

impl Own {
    fn text(&self) -> &str {
        match self {
            Self::Word(w) | Self::Activity(_, w) | Self::Subject(_, w) => w,
        }
    }

    fn in_title(&self, title: &[String]) -> bool {
        match self {
            Self::Word(w) => title.iter().any(|t| same_word(w, t)),
            Self::Activity(p, _) | Self::Subject(p, _) => p.find(title).is_some(),
        }
    }
}

/// How a title relates to the goal.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum About {
    /// It has a word of the goal that says what it is about.
    Word(String),
    /// It has another word of the goal's subject, or a side word of the goal.
    Subject(String),
}

/// A goal, read once when the session starts.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct Goal {
    text: String,
    words: Vec<String>,
    /// Kinds of work, as indexes into [`Goals::works`]: first those the goal names,
    /// then those its subject implies.
    works: Vec<usize>,
    named_works: usize,
    subjects: Vec<usize>,
    own: Vec<Own>,
    /// Words used up by naming the activity ("edit my youtube video").
    spent: Vec<bool>,
}

impl Goals {
    fn from_file(f: File) -> Self {
        Self {
            ignore: f.ignore,
            teaching: patterns(&f.titles.teaching),
            leisure: patterns(&f.titles.leisure),
            call: patterns(&f.titles.call),
            calm: patterns(&f.titles.calm),
            schoolwork: patterns(&f.titles.schoolwork),
            works: f
                .goal
                .into_iter()
                .map(|w| Work {
                    id: w.id,
                    name: w.name,
                    doing: (patterns(&w.doing).into_iter().map(|p| (p, false)))
                        .chain(patterns(&w.about).into_iter().map(|p| (p, true)))
                        .collect(),
                    places: w.work,
                    also: w.also,
                    shows: patterns(&w.shows),
                    learns: w.learns,
                    broad: w.broad,
                    narrow: w.narrow,
                })
                .collect(),
            subjects: f
                .subject
                .into_iter()
                .map(|s| Subject {
                    implies: s.implies,
                    apart: s.apart,
                    words: patterns(&s.words),
                })
                .collect(),
        }
    }

    pub fn read(&self, text: &str) -> Goal {
        // "Anna's PR" is about Anna.
        let tokens = words(&text.replace("'s", "").replace("\u{2019}s", ""));
        let mut spent = vec![false; tokens.len()];
        let mut works: Vec<usize> = Vec::new();
        let mut own: Vec<Own> = Vec::new();
        for (i, w) in self.works.iter().enumerate() {
            let mut hit = false;
            for (p, about) in &w.doing {
                for r in p.all(&tokens) {
                    hit = true;
                    r.clone().for_each(|t| spent[t] = true);
                    let word = Own::Activity(p.clone(), tokens[r].join(" "));
                    if *about && !own.contains(&word) {
                        own.push(word);
                    }
                }
            }
            if hit {
                works.push(i);
            }
        }
        let named_works = works.len();
        let mut known = vec![false; tokens.len()];
        let mut subjects = Vec::new();
        for (i, s) in self.subjects.iter().enumerate() {
            let mut hit = false;
            for p in &s.words {
                for r in p.all(&tokens) {
                    hit = true;
                    r.clone().for_each(|t| known[t] = true);
                    let word = Own::Subject(p.clone(), tokens[r].join(" "));
                    if !own.contains(&word) {
                        own.push(word);
                    }
                }
            }
            if hit {
                subjects.push(i);
                let implied = s.implies.as_ref();
                let work = implied.and_then(|id| self.works.iter().position(|w| &w.id == id));
                works.extend(work.filter(|w| !works.contains(w)));
            }
        }
        for (i, t) in tokens.iter().enumerate() {
            let says_something = t.chars().count() >= 3
                && t.chars().any(char::is_alphabetic)
                && !self.ignore.contains(t);
            if says_something && !spent[i] && !known[i] {
                own.push(Own::Word(t.clone()));
            }
        }
        Goal {
            text: text.trim().to_string(),
            words: tokens,
            works,
            named_works,
            subjects,
            own,
            spent,
        }
    }

    /// Kinds of work the goal names ("Coding", "Writing"), for the person to read.
    pub fn work_names(&self, g: &Goal) -> Vec<String> {
        g.works
            .iter()
            .map(|&i| self.works[i].name.clone())
            .collect()
    }

    /// This is the goal's kind of work: by the kind of place, by the place itself, or
    /// by what the title shows (an essay.md in a code editor).
    pub fn fits(&self, g: &Goal, kind: &Kind, place: &Place, title: &[String]) -> bool {
        g.works.iter().map(|&i| &self.works[i]).any(|w| {
            let named = |k: &String| w.also.iter().any(|a| a.trim_end_matches('.') == k);
            w.places.contains(&kind.id)
                || place.key.as_ref().is_some_and(named)
                || (kind.stance == Stance::Tool && any(&w.shows, title))
        })
    }

    /// A lesson that helps: the goal is about learning or making something, or the
    /// lesson is about doing just this ("How to write a thesis" while writing).
    /// Not a lesson on another subject than the goal's.
    pub fn helps_by_teaching(&self, g: &Goal, title: &[String]) -> bool {
        let named = match g.named_works {
            0 => &g.works[..],
            n => &g.works[..n],
        };
        let other_subject = || {
            let mut known = self.subjects.iter().filter(|s| any(&s.words, title));
            match g.subjects.is_empty() {
                true => self.is_narrow(g) && known.any(|s| s.apart),
                false => known.next().is_some(),
            }
        };
        self.teaches(title)
            && named.iter().map(|&i| &self.works[i]).any(|w| {
                if w.learns {
                    !other_subject()
                } else {
                    w.doing.iter().any(|(p, _)| p.find(title).is_some())
                }
            })
    }

    /// Any work tool can be part of it: "homework" may be code, a drawing or a video.
    /// Not when the subject is known ("biology homework").
    pub fn is_broad(&self, g: &Goal) -> bool {
        g.works.is_empty()
            || (g.subjects.is_empty() && g.works.iter().any(|&i| self.works[i].broad))
    }

    /// About nothing but itself: fixing a bug, answering email. An essay or a poster can
    /// be about anything.
    fn is_narrow(&self, g: &Goal) -> bool {
        !g.works.is_empty() && g.works.iter().all(|&i| self.works[i].narrow)
    }

    /// The right tool with something else in it: a biology essay while fixing a bug or
    /// revising history. Only for a goal that is about itself or names a subject: a blog
    /// post can be about anything. `title` comes without the place's own name. A word
    /// alone says little ("order history"): it takes two in a row ("world war"),
    /// schoolwork beside it ("history essay"), a site for that, or a page named after it.
    pub fn is_elsewhere(&self, g: &Goal, kind: &Kind, title: &[String]) -> bool {
        let ours = |w: &Work| {
            w.places.first() == Some(&kind.id)
                || w.doing.iter().any(|(p, _)| p.find(title).is_some())
        };
        let could_be_it = match self.is_narrow(g) {
            true => g.works.iter().any(|&i| ours(&self.works[i])),
            false => g.subjects.is_empty(),
        };
        if could_be_it || self.about(g, title, &[]).is_some() {
            return false;
        }
        let mut apart = vec![false; title.len()];
        for s in &self.subjects {
            for r in s.words.iter().flat_map(|p| p.all(title)) {
                if !s.apart {
                    return false;
                }
                apart[r].fill(true);
            }
        }
        let near = |i: usize| &title[i.saturating_sub(2)..title.len().min(i + 3)];
        let one_is_enough = kind.schoolwork || kind.stance == Stance::Helper && title.len() <= 2;
        let says = |i: usize| one_is_enough || any(&self.schoolwork, near(i));
        apart.windows(2).any(|w| w[0] && w[1]) || (0..title.len()).any(|i| apart[i] && says(i))
    }

    /// Is the title about the goal? `not` are words that say nothing here, such as
    /// the site's own name: every page of YouTube says "YouTube".
    pub fn about(&self, g: &Goal, title: &[String], not: &[String]) -> Option<About> {
        let own = g
            .own
            .iter()
            .filter(|o| !words(o.text()).iter().all(|w| not.contains(w)))
            .find(|o| o.in_title(title));
        if let Some(o) = own {
            let word = o.text().to_string();
            // In "Kubernetes migration" the second word alone says little.
            let is_subject = |o: &Own| matches!(o, Own::Subject(..));
            let aside = matches!(o, Own::Word(_)) && g.own.iter().any(is_subject);
            return Some(if aside {
                About::Subject(word)
            } else {
                About::Word(word)
            });
        }
        g.subjects.iter().find_map(|&i| {
            let r = self.subjects[i].words.iter().find_map(|p| p.find(title))?;
            Some(About::Subject(title[r].join(" ")))
        })
    }

    pub fn teaches(&self, title: &[String]) -> bool {
        any(&self.teaching, title)
    }

    pub fn is_call(&self, title: &[String]) -> bool {
        any(&self.call, title)
    }

    pub fn is_calm(&self, title: &[String]) -> bool {
        any(&self.calm, title)
    }

    /// The title says it is for fun, and the goal does not ask for that.
    pub fn is_leisure(&self, g: &Goal, title: &[String]) -> bool {
        self.leisure
            .iter()
            .any(|p| p.find(title).is_some() && p.find(&g.words).is_none())
    }
}

impl<'de> Deserialize<'de> for Goals {
    fn deserialize<D: serde::Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        File::deserialize(d).map(Self::from_file)
    }
}

/// Whether a goal mentions a place by name.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Named {
    Yes,
    /// Only as part of naming the activity: "edit my YouTube video" is not about
    /// watching YouTube.
    InPassing,
    No,
}

impl Goal {
    pub fn text(&self) -> &str {
        &self.text
    }

    /// Nothing to go by: no kind of work and no word of its own ("", "Focus").
    pub fn is_open(&self) -> bool {
        self.works.is_empty() && self.own.is_empty()
    }

    /// The words that say what it is about, for the person to read: each once, though
    /// "NCLEX" is both an exam and medicine.
    pub fn about(&self) -> impl Iterator<Item = &str> {
        let texts = self.own.iter().map(Own::text);
        texts.enumerate().filter_map(|(i, t)| {
            let said = self.own[..i].iter().any(|o| o.text() == t);
            (!said).then_some(t)
        })
    }

    pub fn names(&self, places: &Places, place: &Place) -> Named {
        match places.named_in(place, &self.words) {
            Some(r) if self.spent[r.clone()].iter().all(|s| *s) && self.words.len() > r.len() => {
                Named::InPassing
            }
            Some(_) => Named::Yes,
            None => Named::No,
        }
    }

    /// Alike enough that a correction made for one holds for the other: they share
    /// a word of their own, or neither has any and the kind of work is the same.
    pub fn is_like(&self, other: &Goal) -> bool {
        if self.words == other.words {
            return true;
        }
        if self.own.is_empty() || other.own.is_empty() {
            return self.own.is_empty() && other.own.is_empty() && self.works == other.works;
        }
        self.own
            .iter()
            .any(|a| other.own.iter().any(|b| same_word(a.text(), b.text())))
    }
}

#[cfg(test)]
#[path = "goal_tests.rs"]
mod tests;
