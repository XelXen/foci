//! Words and word patterns: how goals, window titles and sites are compared.

use std::ops::Range;

/// Lowercase words of a text. `+` and `#` stay when they end a word (c++, c#),
/// and apostrophes vanish ("let's" = "lets").
pub fn words(text: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut word = String::new();
    let mut signed = false; // the word already ended in + or #
    for c in text.chars() {
        match c {
            '\'' | '\u{2019}' => {}
            '+' | '#' if !word.is_empty() => {
                word.push(c);
                signed = true;
            }
            _ if c.is_alphanumeric() => {
                if signed {
                    out.push(std::mem::take(&mut word));
                    signed = false;
                }
                word.extend(c.to_lowercase());
            }
            _ => {
                if !word.is_empty() {
                    out.push(std::mem::take(&mut word));
                }
                signed = false;
            }
        }
    }
    if !word.is_empty() {
        out.push(word);
    }
    out
}

/// One or more words in a row; "essay*" also matches words that go on after it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Pattern {
    words: Vec<String>,
    open: bool,
}

impl Pattern {
    pub fn new(text: &str) -> Self {
        let trimmed = text.trim();
        let (body, open) = match trimmed.strip_suffix('*') {
            Some(b) => (b, true),
            None => (trimmed, false),
        };
        Self {
            words: words(body),
            open,
        }
    }

    pub fn len(&self) -> usize {
        self.words.len()
    }

    pub fn is_empty(&self) -> bool {
        self.words.is_empty()
    }

    /// Where this pattern first appears in `text`.
    pub fn find(&self, text: &[String]) -> Option<Range<usize>> {
        let n = self.words.len();
        if n == 0 || n > text.len() {
            return None;
        }
        (0..=text.len() - n)
            .find(|&i| self.at(&text[i..i + n]))
            .map(|i| i..i + n)
    }

    /// Every place this pattern appears in `text`.
    pub fn all<'a>(&'a self, text: &'a [String]) -> impl Iterator<Item = Range<usize>> + 'a {
        let n = self.words.len();
        text.windows(n.max(1))
            .enumerate()
            .filter(move |(_, w)| n > 0 && self.at(w))
            .map(move |(i, _)| i..i + n)
    }

    fn at(&self, window: &[String]) -> bool {
        let last = self.words.len() - 1;
        self.words
            .iter()
            .zip(window)
            .enumerate()
            .all(|(i, (p, w))| {
                if i == last && self.open {
                    w.starts_with(p.as_str())
                } else {
                    w == p
                }
            })
    }
}

pub fn patterns(list: &[String]) -> Vec<Pattern> {
    list.iter()
        .map(|t| Pattern::new(t))
        .filter(|p| !p.is_empty())
        .collect()
}

pub fn any(patterns: &[Pattern], text: &[String]) -> bool {
    patterns.iter().any(|p| p.find(text).is_some())
}

/// The same word in another form: lifetime/lifetimes, paint/painting,
/// history/historical, translate/translation. Not react/reaction.
pub fn same_word(a: &str, b: &str) -> bool {
    if a == b {
        return true;
    }
    let shared: usize = a
        .chars()
        .zip(b.chars())
        .take_while(|(x, y)| x == y)
        .map(|(x, _)| x.len_utf8())
        .sum();
    let (ra, rb) = (&a[shared..], &b[shared..]);
    let (short, long) = if ra.len() <= rb.len() {
        (ra, rb)
    } else {
        (rb, ra)
    };
    let stem = a[..shared].chars().count();
    if stem < 3 {
        return false;
    }
    if short.is_empty() && matches!(long, "s" | "es") {
        return true;
    }
    if stem < 4 {
        return false;
    }
    const ENDINGS: &[&str] = &[
        "", "e", "s", "es", "ed", "d", "er", "ers", "r", "rs", "ing", "ings", "y", "ies", "ied",
        "ic", "ics", "ical", "ist", "ists", "al", "ly", "n", "ns",
    ];
    (ENDINGS.contains(&short) && ENDINGS.contains(&long))
        || (short == "e" && matches!(long, "ion" | "ions"))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn w(t: &str) -> Vec<String> {
        words(t)
    }

    #[test]
    fn splits_titles_into_words() {
        assert_eq!(w("(3) Inbox - Gmail"), ["3", "inbox", "gmail"]);
        assert_eq!(w("C++ templates, C#/F#"), ["c++", "templates", "c#", "f#"]);
        assert_eq!(
            w("Let\u{2019}s Play: #8 a+b"),
            ["lets", "play", "8", "a+", "b"]
        );
        assert_eq!(w("Über Café 微積分"), ["über", "café", "微積分"]);
    }

    #[test]
    fn patterns_match_whole_words_in_a_row() {
        let t = w("Finish my history essays tonight");
        assert_eq!(Pattern::new("essay*").find(&t), Some(3..4));
        assert_eq!(Pattern::new("essay").find(&t), None);
        assert_eq!(Pattern::new("history essay*").find(&t), Some(2..4));
        assert_eq!(Pattern::new("my essay*").find(&t), None);
        assert_eq!(Pattern::new("").find(&t), None);
        let twice = w("a b a b a");
        assert_eq!(Pattern::new("a b").all(&twice).count(), 2);
        assert_eq!(Pattern::new("").all(&twice).count(), 0);
    }

    #[test]
    fn a_word_is_found_in_its_other_forms() {
        for (a, b) in [
            ("lifetime", "lifetimes"),
            ("paint", "painting"),
            ("biology", "biological"),
            ("history", "historical"),
            ("economics", "economy"),
            ("translate", "translation"),
            ("car", "cars"),
            ("study", "studies"),
        ] {
            assert!(same_word(a, b) && same_word(b, a), "{a} / {b}");
        }
        for (a, b) in [
            ("react", "reaction"),
            ("car", "care"),
            ("cat", "category"),
            ("calculus", "calculator"),
            ("port", "portfolio"),
            ("über", "übung"),
        ] {
            assert!(!same_word(a, b) && !same_word(b, a), "{a} / {b}");
        }
    }
}
