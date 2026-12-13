//! Ask: a one-box assistant that can act. The model answers in a strict JSON
//! protocol (`{"reply", "actions"}`), not native function calling, so any
//! OpenAI-compatible model works. Every action is validated here before the
//! app runs it. Without AI, [`quick_parse`] handles the common phrasings.

use serde::{Deserialize, Serialize};
use serde_json::Value;

/// What Ask may do. Nothing destructive: no deleting data, no settings beyond the goal.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "tool", content = "args", rename_all = "snake_case")]
pub enum Action {
    StartSession {
        intent: String,
        minutes: Option<u32>,
    },
    StartBreak {
        minutes: Option<u32>,
    },
    EndSession,
    ParkThought {
        text: String,
    },
    AddAlarm {
        label: String,
        in_minutes: f64,
    },
    SetDailyTarget {
        minutes: u32,
    },
}

#[derive(Debug, Clone, PartialEq)]
pub struct AskReply {
    pub reply: String,
    pub actions: Vec<Action>,
}

/// Kept in step with tools/modelbench/src/ask.ts (the benchmark measures this prompt).
pub const ASK_SYSTEM: &str = "You are foci, a calm focus companion on the user's desktop. \
Reply with ONLY a JSON object, even when you refuse: {\"reply\": string, \"actions\": [ {\"tool\": name, \"args\": {...}} ]}. \
Tools: start_session {intent: string, minutes: integer|null}; start_break {minutes: integer|null}; end_session {}; \
park_thought {text: string}; add_alarm {label: string, in_minutes: number}; set_daily_target {minutes: integer}. \
Rules: act only on an explicit request (start, focus on, work on, stop, end, I'm done, take a break, remind me, park, note, set my goal). \
Questions, feelings and advice requests (\"should I...?\", \"I feel...\") never use a tool: answer in the reply, actions []. \
\"note\", \"remember\", \"save for later\" and \"park\" mean park_thought; \"I'm done\" and \"stop\" mean end_session. \
Keep the user's own words for intent, labels and text. A message may ask for two actions: include both, in order. \
You cannot block apps or sites, delete data or change other settings: say so in the reply, actions []. \
\"reply\" is one or two short, plain sentences (no emoji, no praise); answer questions from the context only. \
No prose outside the JSON, no code fences. \
Example: \"start 30 min on taxes\" -> {\"reply\": \"Started.\", \"actions\": [{\"tool\": \"start_session\", \"args\": {\"intent\": \"taxes\", \"minutes\": 30}}]}. \
Example: \"should I stop?\" -> {\"reply\": \"You are 20 min from your goal; one more block gets you there.\", \"actions\": []}";

const MAX_ACTIONS: usize = 3;

pub fn ask_messages(context: &Value, text: &str) -> Vec<(&'static str, String)> {
    let user = serde_json::json!({ "context": context, "message": text.chars().take(500).collect::<String>() });
    vec![("system", ASK_SYSTEM.into()), ("user", user.to_string())]
}

fn validate(a: Action) -> Option<Action> {
    let clean = |s: &str, max: usize| {
        let t: String = s.trim().chars().take(max).collect();
        (!t.is_empty()).then_some(t)
    };
    match a {
        Action::StartSession { intent, minutes } => Some(Action::StartSession {
            intent: clean(&intent, 120).unwrap_or_else(|| "Focus".into()),
            minutes: minutes.filter(|m| (5..=240).contains(m)),
        }),
        Action::StartBreak { minutes } => Some(Action::StartBreak {
            minutes: minutes.filter(|m| (1..=90).contains(m)),
        }),
        Action::EndSession => Some(Action::EndSession),
        Action::ParkThought { text } => clean(&text, 300).map(|text| Action::ParkThought { text }),
        Action::AddAlarm { label, in_minutes } => (in_minutes.is_finite()
            && in_minutes > 0.0
            && in_minutes <= 24.0 * 60.0)
            .then(|| Action::AddAlarm {
                label: clean(&label, 120).unwrap_or_else(|| "Alarm".into()),
                in_minutes,
            }),
        Action::SetDailyTarget { minutes } => (15..=720)
            .contains(&minutes)
            .then_some(Action::SetDailyTarget { minutes }),
    }
}

/// Strict parse (one code fence tolerated). Unknown tools or bad args drop that
/// action, not the reply; a reply without a string `reply` is rejected.
pub fn parse_ask(text: &str) -> Option<AskReply> {
    let mut t = text.trim();
    if let Some(inner) = t.strip_prefix("```json").or_else(|| t.strip_prefix("```")) {
        t = inner.strip_suffix("```")?.trim();
    }
    if !t.starts_with('{') || !t.ends_with('}') {
        return None;
    }
    let v: Value = serde_json::from_str(t).ok()?;
    let reply = v
        .get("reply")?
        .as_str()?
        .trim()
        .chars()
        .take(400)
        .collect::<String>();
    let actions = v
        .get("actions")
        .and_then(Value::as_array)
        .map(|xs| {
            xs.iter()
                .filter_map(|x| {
                    // Models often send `{}` args for end_session, or omit args.
                    let mut x = x.clone();
                    if x.get("tool").and_then(Value::as_str) == Some("end_session") {
                        x = serde_json::json!({ "tool": "end_session" });
                    }
                    serde_json::from_value::<Action>(x).ok()
                })
                .filter_map(validate)
                .take(MAX_ACTIONS)
                .collect()
        })
        .unwrap_or_default();
    Some(AskReply { reply, actions })
}

fn number_before(words: &[&str], units: &[&str]) -> Option<f64> {
    words
        .windows(2)
        .find_map(|w| {
            let n: f64 = w[0]
                .trim_end_matches(|c: char| !c.is_ascii_digit())
                .parse()
                .ok()?;
            units
                .contains(&w[1].trim_end_matches(|c: char| !c.is_alphabetic()))
                .then_some(n)
        })
        .or_else(|| {
            // "25min", "2h"
            words.iter().find_map(|w| {
                let digits: String = w.chars().take_while(char::is_ascii_digit).collect();
                let rest = &w[digits.len()..];
                (!digits.is_empty()
                    && units.contains(&rest.trim_end_matches(|c: char| !c.is_alphabetic())))
                .then(|| digits.parse().ok())
                .flatten()
            })
        })
}

fn minutes_in(lower: &str) -> Option<f64> {
    let words: Vec<&str> = lower.split_whitespace().collect();
    // Whole units only: "3 math" is not three minutes.
    let m = number_before(&words, &["m", "min", "mins", "minute", "minutes"]);
    let h = number_before(&words, &["h", "hr", "hrs", "hour", "hours"]).map(|h| h * 60.0);
    m.or(h)
}

/// Offline commands: "start 25 min on the report", "break", "done for now",
/// "remind me in 10 min to stretch", "park: call mum", "goal 3 hours".
pub fn quick_parse(text: &str) -> Option<AskReply> {
    let t = text.trim();
    let lower = t.to_lowercase();
    // Whole words: "end" must not fire on "endpoint", nor "note" on "notebook".
    let says = |ps: &[&str]| {
        ps.iter().any(|p| {
            lower
                .strip_prefix(p)
                .is_some_and(|rest| p.ends_with(':') || !rest.starts_with(char::is_alphanumeric))
        })
    };
    let after = |sep: &str| {
        lower
            .find(sep)
            .map(|i| t[i + sep.len()..].trim().trim_end_matches('.').to_string())
    };
    let one = |reply: &str, a: Action| {
        validate(a).map(|a| AskReply {
            reply: reply.into(),
            actions: vec![a],
        })
    };

    if says(&["park", "parking", "note", "notes", "remember to", "later:"]) {
        let text = t
            .split_once(':')
            .map(|x| x.1)
            .unwrap_or_else(|| t.split_once(' ').map_or("", |x| x.1))
            .trim()
            .to_string();
        return one("Parked for later.", Action::ParkThought { text });
    }
    if says(&["remind me", "alarm", "alarms", "timer", "timers"]) {
        let mins = minutes_in(&lower)?;
        let label = after(" to ").unwrap_or_else(|| "Reminder".into());
        return one(
            &format!("I'll remind you in {} min.", mins.round()),
            Action::AddAlarm {
                label,
                in_minutes: mins,
            },
        );
    }
    if says(&["break", "take a break", "pause"]) {
        return one(
            "Enjoy the break.",
            Action::StartBreak {
                minutes: minutes_in(&lower).map(|m| m as u32),
            },
        );
    }
    if says(&[
        "stop", "stopping", "end", "ending", "done", "finish", "finished",
    ]) {
        return one("Session ended.", Action::EndSession);
    }
    if says(&["goal", "goals", "daily goal", "target", "set goal"]) {
        let m = minutes_in(&lower).or_else(|| {
            lower
                .split_whitespace()
                .find_map(|w| w.parse::<f64>().ok())
                .map(|h| h * 60.0)
        })?;
        return one(
            "Daily goal updated.",
            Action::SetDailyTarget { minutes: m as u32 },
        );
    }
    if says(&["start", "starting", "focus", "focusing", "begin", "work on"]) {
        let intent = after(" on ")
            .or_else(|| after(": "))
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| "Focus".into());
        let minutes = minutes_in(&lower).map(|m| m as u32);
        return one(
            "Started. I'll stay out of the way.",
            Action::StartSession { intent, minutes },
        );
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_replies_and_validates_actions() {
        let r = parse_ask(
            r#"{"reply":"On it.","actions":[{"tool":"start_session","args":{"intent":"Q4 report","minutes":50}},{"tool":"delete_everything","args":{}},{"tool":"end_session","args":{}}]}"#,
        );
        let r = r.unwrap_or_else(|| panic!("should parse"));
        assert_eq!(r.reply, "On it.");
        assert_eq!(
            r.actions,
            vec![
                Action::StartSession {
                    intent: "Q4 report".into(),
                    minutes: Some(50)
                },
                Action::EndSession
            ]
        );
    }

    #[test]
    fn rejects_bad_args_and_prose() {
        assert_eq!(parse_ask("Sure! here you go"), None);
        let r = parse_ask(
            r#"{"reply":"x","actions":[{"tool":"add_alarm","args":{"label":"x","in_minutes":-5}},{"tool":"set_daily_target","args":{"minutes":5000}}]}"#,
        );
        assert_eq!(r.map(|r| r.actions.len()), Some(0));
        assert_eq!(parse_ask(r#"{"actions":[]}"#), None, "reply is required");
    }

    #[test]
    fn missing_optional_args_are_none() {
        let r = parse_ask(
            r#"{"reply":"ok","actions":[{"tool":"start_break","args":{}},{"tool":"start_session","args":{"intent":"x","minutes":null}},{"tool":"end_session"}]}"#,
        );
        assert_eq!(
            r.map(|r| r.actions),
            Some(vec![
                Action::StartBreak { minutes: None },
                Action::StartSession {
                    intent: "x".into(),
                    minutes: None
                },
                Action::EndSession
            ])
        );
    }

    #[test]
    fn caps_actions() {
        let a = r#"{"tool":"park_thought","args":{"text":"x"}}"#;
        let r = parse_ask(&format!(
            r#"{{"reply":"ok","actions":[{a},{a},{a},{a},{a}]}}"#
        ));
        assert_eq!(r.map(|r| r.actions.len()), Some(3));
    }

    #[test]
    fn quick_commands() {
        let q = |s: &str| quick_parse(s).map(|r| r.actions);
        assert_eq!(
            q("start 25 min on the quarterly report"),
            Some(vec![Action::StartSession {
                intent: "the quarterly report".into(),
                minutes: Some(25)
            }])
        );
        assert_eq!(
            q("Focus on Rust lifetimes"),
            Some(vec![Action::StartSession {
                intent: "Rust lifetimes".into(),
                minutes: None
            }])
        );
        assert_eq!(
            q("remind me in 10 min to stretch"),
            Some(vec![Action::AddAlarm {
                label: "stretch".into(),
                in_minutes: 10.0
            }])
        );
        assert_eq!(
            q("alarm 2h to call the bank"),
            Some(vec![Action::AddAlarm {
                label: "call the bank".into(),
                in_minutes: 120.0
            }])
        );
        assert_eq!(
            q("park: email Sam"),
            Some(vec![Action::ParkThought {
                text: "email Sam".into()
            }])
        );
        assert_eq!(
            q("break 15 min"),
            Some(vec![Action::StartBreak { minutes: Some(15) }])
        );
        assert_eq!(q("done"), Some(vec![Action::EndSession]));
        assert_eq!(
            q("goal 3 hours"),
            Some(vec![Action::SetDailyTarget { minutes: 180 }])
        );
        assert_eq!(q("how was my week?"), None);
        // Words that only begin like a command are not commands.
        for text in [
            "endpoint is broken",
            "notebook ideas",
            "stopwatch",
            "breakfast at 9",
            "startup plan",
        ] {
            assert_eq!(q(text), None, "{text}");
        }
        assert_eq!(q("finished."), Some(vec![Action::EndSession]));
        // "3 math" is not three minutes, and "10 marketing" is not ten.
        assert_eq!(
            q("work on 10 marketing slides"),
            Some(vec![Action::StartSession {
                intent: "10 marketing slides".into(),
                minutes: None
            }])
        );
    }
}
