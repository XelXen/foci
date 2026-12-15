//! The chronicle (ADR 0009): what a block's life in the tank meant, as short
//! lines the panel shows when the block ends. Pure: facts in, sentences out.

use super::life::{Fate, Outcome};
use std::collections::BTreeMap;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Entry {
    /// mutant, first, hunt, starve, boom, crash, collapse, lead, record, births, crowd, retire, murk, quiet.
    pub kind: &'static str,
    pub text: String,
    pub family: Option<i64>,
    /// For a mutant: its index in `Outcome::born`.
    pub born: Option<usize>,
}

/// Family sizes, by family id.
pub type Census = BTreeMap<i64, u32>;

pub struct Story<'a> {
    pub before: &'a Census,
    pub after: &'a Census,
    pub outcome: &'a Outcome,
    /// Founder name for a family id.
    pub family: &'a dyn Fn(i64) -> String,
    /// Species display name for a species id.
    pub species: &'a dyn Fn(&str) -> String,
    /// Names given to mutants: (index in `born`, name).
    pub named: &'a [(usize, String)],
    /// Traits this tank had never had before this block.
    pub firsts: &'a [&'static str],
    pub max_generation_before: u32,
    pub quality: f64,
}

fn a_an(word: &str) -> &'static str {
    if word.starts_with(['a', 'e', 'i', 'o', 'u', 'A', 'E', 'I', 'O', 'U']) {
        "An"
    } else {
        "A"
    }
}

fn plural(n: u32, one: &str, many: &str) -> String {
    format!("{n} {}", if n == 1 { one } else { many })
}

fn with_trait(t: &str) -> &'static str {
    match t {
        "teeth" => "with teeth",
        "luminous" => "glowing brighter than any before it",
        "giant" => "twice the usual size",
        "tiny" => "barely the size of a grain",
        "swift" => "faster than anything in the tank",
        "albino" => "pure white",
        _ => "in colours its family never had",
    }
}

pub fn narrate(s: &Story) -> Vec<Entry> {
    let mut out = Vec::new();
    let fam = |f: i64| format!("{}'s family", (s.family)(f));

    if s.quality < 0.5 {
        out.push(Entry {
            kind: "murk",
            text: "The water clouded while you drifted, so food was scarce.".into(),
            family: None,
            born: None,
        });
    }
    // Mutants first: they are the surprises.
    for (i, name) in s.named {
        let Some(nb) = s.outcome.born.get(*i) else {
            continue;
        };
        let Some(t) = nb.new_traits.first() else {
            continue;
        };
        let sp = (s.species)(&nb.species);
        // A school's name is plural ("Glass Minnows"): one of them was born.
        let who = if nb.kind == "school" {
            format!("One of the {sp}")
        } else {
            format!("{} {sp}", a_an(&sp))
        };
        let mut text = format!(
            "{who} was born {} in {}. Call it {name}.",
            with_trait(t),
            fam(nb.family)
        );
        if s.firsts.contains(t) {
            text.push_str(if *t == "teeth" {
                " The first hunter your tank ever grew."
            } else {
                " A first for your tank."
            });
        }
        out.push(Entry {
            kind: if s.firsts.contains(t) {
                "first"
            } else {
                "mutant"
            },
            text,
            family: Some(nb.family),
            born: Some(*i),
        });
    }
    // Hunts, grouped by who caught whom.
    let mut caught: BTreeMap<(i64, i64), u32> = BTreeMap::new();
    let mut starved: BTreeMap<i64, u32> = BTreeMap::new();
    let mut crowded: BTreeMap<i64, u32> = BTreeMap::new();
    let mut retired: Vec<String> = Vec::new();
    for d in &s.outcome.fates {
        match d.fate {
            Fate::Eaten { by } => *caught.entry((by, d.family)).or_default() += 1,
            Fate::Starved => *starved.entry(d.family).or_default() += 1,
            Fate::Crowded => *crowded.entry(d.family).or_default() += 1,
            Fate::Retired => retired.push((s.family)(d.family)),
        }
    }
    for ((by, prey), n) in &caught {
        let text = if by == prey {
            format!(
                "With nothing else in reach, {}'s hunters turned on their own: {} lost.",
                (s.family)(*by),
                n
            )
        } else {
            format!(
                "{}'s hunters caught {} of {}.",
                (s.family)(*by),
                n,
                fam(*prey)
            )
        };
        out.push(Entry {
            kind: "hunt",
            text,
            family: Some(*by),
            born: None,
        });
    }
    for (f, n) in &starved {
        out.push(Entry {
            kind: "starve",
            text: format!(
                "{} of {}'s hunters found nothing to catch and starved.",
                n,
                (s.family)(*f)
            ),
            family: Some(*f),
            born: None,
        });
    }
    // How families changed.
    for (f, &was) in s.before {
        let now = s.after.get(f).copied().unwrap_or(0);
        let name = (s.family)(*f);
        if was > 1 && now == 1 {
            out.push(Entry {
                kind: "collapse",
                text: format!("{name}'s line is down to {name} alone."),
                family: Some(*f),
                born: None,
            });
        } else if was >= 4 && now * 2 <= was {
            out.push(Entry {
                kind: "crash",
                text: format!("{} crashed from {was} to {now}.", fam(*f)),
                family: Some(*f),
                born: None,
            });
        } else if now >= 4 && now >= was * 2 {
            out.push(Entry {
                kind: "boom",
                text: format!(
                    "{} {} to {now}.",
                    fam(*f),
                    if now >= was * 3 {
                        "exploded"
                    } else {
                        "doubled"
                    }
                ),
                family: Some(*f),
                born: None,
            });
        }
    }
    let lead = |c: &Census| {
        c.iter()
            .max_by(|a, b| a.1.cmp(b.1).then(b.0.cmp(a.0)))
            .map(|(f, n)| (*f, *n))
    };
    let second = |c: &Census, top: i64| {
        c.iter()
            .filter(|(f, _)| **f != top)
            .map(|(_, n)| *n)
            .max()
            .unwrap_or(0)
    };
    if let (Some((was, _)), Some((now, n))) = (lead(s.before), lead(s.after)) {
        // Only a clear lead is news.
        if was != now && n >= 5 && n >= second(s.after, now) + 2 {
            out.push(Entry {
                kind: "lead",
                text: format!("{} is now the largest in the tank, with {n}.", fam(now)),
                family: Some(now),
                born: None,
            });
        }
    }
    let deepest = s.outcome.born.iter().max_by_key(|b| b.generation);
    if let Some(b) = deepest {
        let g = b.generation;
        if g > s.max_generation_before && g / 5 > s.max_generation_before / 5 {
            out.push(Entry {
                kind: "record",
                text: format!(
                    "{}'s line reached generation {g}, the deepest yet.",
                    (s.family)(b.family)
                ),
                family: Some(b.family),
                born: None,
            });
        }
    }
    // Births and departures, briefly.
    let mut births: BTreeMap<i64, u32> = BTreeMap::new();
    for b in &s.outcome.born {
        *births.entry(b.family).or_default() += 1;
    }
    let total: u32 = births.values().sum();
    if total > 0 {
        let mut by: Vec<(i64, u32)> = births.into_iter().collect();
        by.sort_by_key(|b| std::cmp::Reverse(b.1));
        let parts: Vec<String> = by
            .iter()
            .take(3)
            .map(|(f, n)| format!("{n} to {}", (s.family)(*f)))
            .collect();
        out.push(Entry {
            kind: "births",
            text: format!(
                "{} born: {}.",
                plural(total, "young one", "young"),
                parts.join(", ")
            ),
            family: None,
            born: None,
        });
    }
    let left: u32 = crowded.values().sum();
    if left > 0 {
        out.push(Entry {
            kind: "crowd",
            text: format!(
                "The tank was full, so {} swam off to the open ocean.",
                plural(left, "creature", "creatures")
            ),
            family: None,
            born: None,
        });
    }
    match retired.as_slice() {
        [] => {}
        [one] => out.push(Entry {
            kind: "retire",
            text: format!("{one} never founded a line and retired to the reef to make room."),
            family: None,
            born: None,
        }),
        many => out.push(Entry {
            kind: "retire",
            text: format!(
                "{} retired to the reef to make room: their lines never took hold.",
                many.join(", ")
            ),
            family: None,
            born: None,
        }),
    }
    if out.is_empty() {
        out.push(Entry {
            kind: "quiet",
            text: "A quiet block. The tank rested.".into(),
            family: None,
            born: None,
        });
    }
    out
}
