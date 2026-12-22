//! Commands foci understands without AI: "start 25 min on the report", "take a break",
//! "done for now", "park: call mum", "remind me at 5 pm to stretch", "goal 3 hours".
//! What only sounds like a command is not one: "finish the report" ends nothing.

use crate::ask::{Action, validate};
use crate::times::{Found, Word, due, length};

const PARK: [&str; 7] = [
    "park",
    "park this",
    "note",
    "note that",
    "note to self",
    "remember",
    "remember to",
];
const REMIND: [&str; 11] = [
    "remind me",
    "reminder",
    "set a reminder",
    "alarm",
    "set an alarm",
    "set alarm",
    "timer",
    "set a timer",
    "set timer",
    "start a timer",
    "start the timer",
];
const START: [&str; 11] = [
    "start",
    "starting",
    "focus",
    "focusing",
    "begin",
    "work on",
    "working on",
    "let's start",
    "let's begin",
    "let's focus",
    "let's work",
];
/// Work that says so itself: "study biology for 45 min".
const WORK: [&str; 16] = [
    "study", "read", "write", "learn", "code", "practice", "review", "revise", "draft", "edit",
    "draw", "design", "prepare", "research", "do", "finish",
];
const STOP: [&str; 8] = [
    "stop", "stopping", "end", "ending", "done", "finish", "finished", "quit",
];
const MORE: [&str; 3] = ["more", "add", "extend"];
/// Words that change nothing about a command.
const FILLER: [&str; 37] = [
    "", "a", "an", "the", "my", "this", "it", "me", "i", "i'm", "im", "am", "we", "let's", "to",
    "for", "of", "now", "here", "today", "please", "just", "and", "all", "day", "session", "focus",
    "focusing", "work", "working", "block", "dive", "time", "another", "need", "want", "give",
];

/// The command in `text`, if it is one. `now` is the time of day, in minutes.
pub fn quick_parse(text: &str, now: f64) -> Option<Action> {
    let text = match text.trim().split_once(':') {
        // "park:call mum"
        Some((first, rest)) if !first.contains(char::is_whitespace) => format!("{first}: {rest}"),
        _ => text.to_string(),
    };
    let lower = text.to_lowercase().replace('’', "'");
    let bare = lower
        .split_whitespace()
        .map(|w| w.trim_matches(|c: char| !c.is_alphanumeric()));
    let words: Vec<Word> = text.split_whitespace().zip(bare).collect();
    command(&words, now).and_then(validate)
}

fn command(words: &[Word], now: f64) -> Option<Action> {
    let colon = words.first().is_some_and(|w| w.0.ends_with(':'));
    let named = || after(words, &["later", "idea", "notes"]).filter(|_| colon);
    if let Some(thought) = after(words, &PARK).or_else(named) {
        let text = join(skip(thought, &[]));
        return Some(Action::ParkThought { text });
    }
    let (left, minutes) = without(words, due(words, now));
    if let Some(label) = after(&left, &REMIND) {
        return Some(Action::AddAlarm {
            label: join(skip(label, &["to", "about", "that", "for", "of"])),
            in_minutes: minutes?,
        });
    }

    let found = length(words);
    let at = found.as_ref().map(|(at, _)| at.start);
    if at.is_some_and(|i| i > 0 && ["in", "after"].contains(&words[i - 1].1)) {
        return None; // "break in 10 min": foci does a thing now or not at all.
    }
    let (left, long) = without(words, found);
    let minutes = long.map(|m| m.round() as u32);
    let asks = words.last().is_some_and(|w| w.0.ends_with('?'));
    let has = |some: &[&str]| words.iter().any(|w| some.contains(&w.1));
    // One of the `key` words, and else only such as change nothing.
    let only = |key: &[&str], with: &[&str]| {
        let known = |w: &Word| [key, with, &FILLER].iter().any(|some| some.contains(&w.1));
        !asks && has(key) && left.iter().all(known)
    };

    if only(&["resume", "continue", "back"], &["go"])
        || only(&["over", "skip"], &["break", "is"])
        || (has(&["break"]) && only(&STOP, &["break", "with"]))
    {
        return Some(Action::ResumeWork);
    }
    let kinds = [
        "take", "have", "start", "short", "quick", "long", "coffee", "lunch", "more", "go", "on",
    ];
    if only(&["break", "pause"], &kinds) {
        return Some(Action::StartBreak { minutes });
    }
    if only(&MORE, &["by"]) {
        return Some(Action::Extend { minutes: minutes? });
    }
    let done = after(&left, &["done with", "finished with", "i'm done with"]);
    if long.is_none() && (done.is_some() || only(&STOP, &["on", "up"])) {
        return Some(Action::EndSession);
    }
    if let Some(minutes) = daily_goal(&left, long) {
        return Some(Action::SetDailyTarget { minutes });
    }
    let start = |intent| Some(Action::StartSession { intent, minutes });
    if let Some(about) = after(&left, &START) {
        return start(goal(about));
    }
    // With a length, "25 min on the report" and "study biology for 45 min" are starts too.
    let first = left.first().map_or("", |w| w.1);
    match first {
        _ if asks || long.is_none() => None,
        "on" | "of" | "for" | "session" if at == Some(0) => start(goal(&left)),
        verb if WORK.contains(&verb) => start(join(&left)),
        _ => None,
    }
}

/// "goal 3 hours", "set my daily goal to 90 min". A number alone is hours up to 12.
fn daily_goal(words: &[Word], minutes: Option<f64>) -> Option<u32> {
    const WITH: [&str; 7] = ["set", "daily", "new", "change", "make", "is", "per"];
    let number = |w: &Word| w.1.parse::<f64>().ok();
    let known = |w: &Word| {
        let goal = ["goal", "target"].contains(&w.1);
        goal || WITH.contains(&w.1) || FILLER.contains(&w.1) || number(w).is_some()
    };
    let named = words.iter().any(|w| ["goal", "target"].contains(&w.1));
    if !named || !words.iter().all(known) {
        return None;
    }
    let alone = || words.iter().find_map(number);
    let hours = |n: f64| if n <= 12.0 { n * 60.0 } else { n };
    minutes.or_else(|| alone().map(hours)).map(|m| m as u32)
}

/// What follows the longest of these commands, if the words begin with one.
fn after<'w, 'a>(words: &'w [Word<'a>], commands: &[&str]) -> Option<&'w [Word<'a>]> {
    let len = |c: &&str| {
        let n = c.split(' ').count();
        let begins = words.len() >= n && c.split(' ').zip(words).all(|(c, w)| c == w.1);
        begins.then_some(n)
    };
    words.get(commands.iter().filter_map(len).max()?..)
}

/// Without the words found, and without the "for" or "in about" before them.
fn without<'a>(words: &[Word<'a>], found: Found) -> (Vec<Word<'a>>, Option<f64>) {
    let Some((at, minutes)) = found else {
        return (words.to_vec(), None);
    };
    let mut from = at.start;
    for before in [&["about", "around"][..], &["for", "in", "after", "at"]] {
        from -= usize::from(from > 0 && before.contains(&words[from - 1].1));
    }
    let left = [&words[..from], &words[at.end..]].concat();
    (left, Some(minutes))
}

/// What a session is about. "A session on taxes" is about taxes, and "a new essay" about
/// a new essay.
fn goal(words: &[Word]) -> String {
    const LINK: [&str; 6] = ["", "on", "of", "for", "with", "session"];
    const LEAD: [&str; 12] = [
        "a", "an", "the", "my", "new", "deep", "focus", "focusing", "work", "working", "block",
        "dive",
    ];
    let said = |w: &Word| !["", "please", "now"].contains(&w.1);
    let words = &words[..words.iter().rposition(said).map_or(0, |i| i + 1)];
    let link = |w: &Word| LINK.contains(&w.1);
    let lead = words
        .iter()
        .take_while(|w| link(w) || LEAD.contains(&w.1))
        .count();
    let linked = words[..lead].iter().rposition(link).map_or(0, |i| i + 1);
    join(&words[if lead == words.len() { lead } else { linked }..])
}

/// The words after these, and after a dash.
fn skip<'w, 'a>(words: &'w [Word<'a>], lead: &[&str]) -> &'w [Word<'a>] {
    let said = |w: &Word| !w.1.is_empty() && !lead.contains(&w.1);
    &words[words.iter().position(said).unwrap_or(words.len())..]
}

/// As it was typed, without a full stop.
fn join(words: &[Word]) -> String {
    let words: Vec<&str> = words.iter().map(|w| w.0).collect();
    words.join(" ").trim_end_matches(['.', ',']).to_string()
}

#[cfg(test)]
#[path = "quick_tests.rs"]
mod tests;
