//! Lengths and times of day in a typed command: "25 min", "1h30m", "half an hour",
//! "in 10", "at 5 pm".

use std::ops::Range;

/// A word as it was typed, and in lower case without the punctuation around it.
pub(crate) type Word<'a> = (&'a str, &'a str);

/// Where some words stand, and the minutes they mean.
pub(crate) type Found = Option<(Range<usize>, f64)>;

/// foci has no calendar: a reminder for one of these is not one for today.
const DAYS: [&str; 9] = [
    "tomorrow",
    "tonight",
    "monday",
    "tuesday",
    "wednesday",
    "thursday",
    "friday",
    "saturday",
    "sunday",
];

fn word<'a>(words: &[Word<'a>], i: usize) -> &'a str {
    words.get(i).map_or("", |w| w.1)
}

/// The first length of time. A number needs its unit, or a place where only minutes fit:
/// "3 math" is not three minutes, "start 25" is twenty-five.
pub(crate) fn length(words: &[Word]) -> Found {
    let all = 0..words.len();
    all.clone()
        .find_map(|i| length_at(words, i))
        .or_else(|| all.clone().find_map(|i| plain_at(words, i)))
}

/// Minutes from `now` until a reminder is due: "in 10 min" or "at 5 pm", whichever is said
/// first, or else a length or a time alone ("timer 10 min", "alarm 17:30").
pub(crate) fn due(words: &[Word], now: f64) -> Found {
    let dated = words.iter().any(|w| DAYS.contains(&w.1));
    let first = |i: usize| match word(words, i) {
        "in" | "after" => length_at(words, i + 1).or_else(|| plain_at(words, i + 1)),
        "at" if !dated => clock_at(words, i + 1, now),
        _ => None,
    };
    let said = (0..words.len()).find_map(first);
    if dated {
        return said;
    }
    let exact = |i: usize| {
        let half = |i| ["am", "pm"].iter().any(|h| word(words, i).ends_with(h));
        let clock = word(words, i).contains(':') || half(i) || half(i + 1);
        clock.then(|| clock_at(words, i, now)).flatten()
    };
    said.or_else(|| length(words))
        .or_else(|| (0..words.len()).find_map(exact))
}

/// What may follow a number that has no unit of its own.
const NEXT: [&str; 5] = ["", "on", "to", "of", "for"];

/// The length that begins at word `i`, with all its parts: "1h 30m", "1 hour 30", "2 hours
/// and a half".
fn length_at(words: &[Word], i: usize) -> Found {
    let (mut end, mut total) = (i, 0.0);
    loop {
        let and = usize::from(end > i && word(words, end) == "and");
        let rest: Option<u32> = word(words, end).parse().ok().filter(|m| *m < 60);
        if let Some((n, minutes)) = part(words, end + and) {
            (end, total) = (end + and + n, total + minutes);
        } else if and == 1 && (word(words, end + 1), word(words, end + 2)) == ("a", "half") {
            (end, total) = (end + 3, total + 30.0);
        } else if let (Some(m), true) =
            (rest, total >= 60.0 && NEXT.contains(&word(words, end + 1)))
        {
            return Some((i..end + 1, total + f64::from(m)));
        } else {
            return (end > i).then_some((i..end, total));
        }
    }
}

/// One part of a length: how many words it takes, and its minutes.
fn part(words: &[Word], i: usize) -> Option<(usize, f64)> {
    let word = |i: usize| word(words, i);
    let hour = |i: usize| per_minute(word(i)) == Some(60.0);
    let of_an_hour = |i: usize| word(i) == "of" && word(i + 1) == "an" && hour(i + 2);
    match word(i) {
        "a" if ["half", "quarter"].contains(&word(i + 1)) => {
            part(words, i + 1).map(|(n, minutes)| (n + 1, minutes))
        }
        "half" if hour(i + 1) => Some((2, 30.0)),
        "half" if word(i + 1) == "an" && hour(i + 2) => Some((3, 30.0)),
        "quarter" if of_an_hour(i + 1) => Some((4, 15.0)),
        "three" if word(i + 1) == "quarters" && of_an_hour(i + 2) => Some((5, 45.0)),
        "a" | "an" if hour(i + 1) => Some((2, 60.0)),
        w => minutes_of(w).map(|m| (1, m)).or_else(|| {
            // "10 more min"
            let unit = i + 1 + usize::from(word(i + 1) == "more");
            Some((unit + 1 - i, number(w)? * per_minute(word(unit))?))
        }),
    }
}

/// A number where only minutes fit: "start 25", "break 10", "in 10 to stretch".
fn plain_at(words: &[Word], i: usize) -> Found {
    const BEFORE: [&str; 12] = [
        "for", "in", "by", "start", "focus", "begin", "break", "pause", "timer", "alarm", "add",
        "session",
    ];
    let before = word(words, i.checked_sub(1)?);
    let n: u32 = word(words, i).parse().ok()?;
    let fits = BEFORE.contains(&before)
        && NEXT.contains(&word(words, i + 1))
        && (1..=240).contains(&n)
        // "reading for 101" is for a course.
        && (before != "for" || n.is_multiple_of(5));
    fits.then_some((i..i + 1, f64::from(n)))
}

fn number(w: &str) -> Option<f64> {
    const WORDS: [(&str, f64); 12] = [
        ("one", 1.0),
        ("two", 2.0),
        ("three", 3.0),
        ("four", 4.0),
        ("five", 5.0),
        ("ten", 10.0),
        ("fifteen", 15.0),
        ("twenty", 20.0),
        ("thirty", 30.0),
        ("forty", 40.0),
        ("forty-five", 45.0),
        ("fifty", 50.0),
    ];
    let named = || WORDS.iter().find(|(n, _)| *n == w).map(|(_, v)| *v);
    let digits = w.starts_with(|c: char| c.is_ascii_digit());
    digits.then(|| w.parse().ok()).flatten().or_else(named)
}

/// "25min", "2h", "1.5h", "1h30m" in minutes.
fn minutes_of(word: &str) -> Option<f64> {
    let mut rest = word;
    let mut total = 0.0;
    while !rest.is_empty() {
        let digits = rest
            .find(|c: char| !c.is_ascii_digit() && c != '.')
            .filter(|&i| i > 0)?;
        let unit = rest[digits..]
            .find(|c: char| c.is_ascii_digit())
            .map_or(rest.len(), |i| i + digits);
        total += rest[..digits].parse::<f64>().ok()? * per_minute(&rest[digits..unit])?;
        rest = &rest[unit..];
    }
    (total > 0.0).then_some(total)
}

fn per_minute(unit: &str) -> Option<f64> {
    match unit {
        "m" | "min" | "mins" | "minute" | "minutes" => Some(1.0),
        "h" | "hr" | "hrs" | "hour" | "hours" => Some(60.0),
        _ => None,
    }
}

/// The minutes from `now` until the clock shows the time at word `i`: "5 pm", "17:30",
/// "noon". "5" is the next time it does, morning or evening.
fn clock_at(words: &[Word], i: usize, now: f64) -> Found {
    let half = |w: &str| match w {
        "am" | "a.m" => Some(0),
        "pm" | "p.m" => Some(720),
        _ => None,
    };
    let w = match word(words, i) {
        "noon" => "12pm",
        "midnight" => "12am",
        w => w,
    };
    let digits = w.trim_end_matches(char::is_alphabetic);
    let (own, next) = (&w[digits.len()..], half(word(words, i + 1)));
    let half = if own.is_empty() {
        next
    } else {
        Some(half(own)?)
    };
    let (h, m) = digits.split_once([':', '.']).unwrap_or((digits, "0"));
    let (h, m): (u32, u32) = (h.parse().ok()?, m.parse().ok()?);
    let twelve = (1..=12).contains(&h);
    if m > 59 || h > 23 || (half.is_some() && !twelve) {
        return None;
    }
    let until = |t: u32| (f64::from(t) - now).rem_euclid(1440.0);
    let morning = h % 12 * 60 + m;
    let minutes = match half {
        Some(half) => until(morning + half),
        None if twelve => until(morning).min(until(morning + 720)),
        None => until(h * 60 + m),
    };
    let end = i + 1 + usize::from(own.is_empty() && next.is_some());
    Some((i..end, minutes))
}
