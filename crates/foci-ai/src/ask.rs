//! Ask: a one-box assistant that can act. The model answers in a strict JSON
//! protocol (`{"reply", "actions"}`), not native function calling, so any
//! OpenAI-compatible model works. Every action is validated here before the
//! app runs it. Common phrasings need no model: see quick.rs.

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
    /// This one and the next are for typed commands; the prompt does not offer them.
    ResumeWork,
    Extend {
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

pub(crate) fn validate(a: Action) -> Option<Action> {
    let clean = |s: &str, max: usize| {
        let t: String = s.trim().chars().take(max).collect();
        (!t.is_empty()).then_some(t)
    };
    // The nearest length there is; models write 0 for "none given".
    let within = |minutes: Option<u32>, least: u32, most: u32| {
        minutes.filter(|m| *m > 0).map(|m| m.clamp(least, most))
    };
    match a {
        Action::StartSession { intent, minutes } => Some(Action::StartSession {
            intent: clean(&intent, 120).unwrap_or_default(),
            minutes: within(minutes, 5, 180),
        }),
        Action::StartBreak { minutes } => Some(Action::StartBreak {
            minutes: within(minutes, 1, 90),
        }),
        Action::EndSession => Some(Action::EndSession),
        Action::ParkThought { text } => clean(&text, 300).map(|text| Action::ParkThought { text }),
        Action::AddAlarm { label, in_minutes } => (in_minutes.is_finite()
            && in_minutes > 0.0
            && in_minutes <= 24.0 * 60.0)
            .then(|| Action::AddAlarm {
                label: clean(&label, 120).unwrap_or_else(|| "Reminder".into()),
                in_minutes,
            }),
        Action::SetDailyTarget { minutes } => (15..=720)
            .contains(&minutes)
            .then_some(Action::SetDailyTarget { minutes }),
        Action::ResumeWork => Some(Action::ResumeWork),
        Action::Extend { minutes } => (1..=180)
            .contains(&minutes)
            .then_some(Action::Extend { minutes }),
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
}
