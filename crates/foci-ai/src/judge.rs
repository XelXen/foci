//! Prompts and strict parsing for the judge and the summarizer.

use foci_core::Observed;

/// The same as in tools/modelbench/src/judge.ts, which measures it (a test there compares them).
pub const JUDGE_SYSTEM: &str = "You classify whether the user's current window matches their stated work intent. \
Reply with ONLY a JSON object: {\"label\":\"on_task\"|\"off_task\"|\"neutral\",\"confidence\":0..1}. \
neutral = system UI, file pickers, meetings, or truly ambiguous. \
Social feeds, entertainment, shopping and news are off_task unless the title itself clearly serves the intent. \
No prose, no code fences.";

pub const SUMMARY_SYSTEM: &str = "Write ONE short, plain sentence (max 14 words) recapping a focus session for the user's own log. \
Second person, past tense, no praise, no emoji, no quotes.";

#[derive(Debug, Clone, PartialEq)]
pub struct JudgeInput {
    pub intent: String,
    pub app: String,
    pub domain: Option<String>,
    pub title: String,
}

/// `send_title = false` (local-only mode with a remote endpoint) keeps titles and
/// domains on the machine; the judge then sees the app name only.
pub fn judge_messages(i: &JudgeInput, send_title: bool) -> Vec<(&'static str, String)> {
    let user = serde_json::json!({
        "intent": i.intent,
        "app": i.app,
        "domain": if send_title { i.domain.clone() } else { None },
        "title": if send_title { i.title.chars().take(160).collect::<String>() } else { String::new() },
    });
    vec![("system", JUDGE_SYSTEM.into()), ("user", user.to_string())]
}

/// Strict, with one mercy: a single code fence around the object is stripped.
pub fn parse_verdict(text: &str) -> Option<(Observed, f32)> {
    let mut t = text.trim();
    if let Some(inner) = t.strip_prefix("```json").or_else(|| t.strip_prefix("```")) {
        t = inner.strip_suffix("```")?.trim();
    }
    if !t.starts_with('{') || !t.ends_with('}') {
        return None;
    }
    let v: serde_json::Value = serde_json::from_str(t).ok()?;
    let label = match v.get("label")?.as_str()? {
        "on_task" => Observed::OnTask,
        "off_task" => Observed::OffTask,
        "neutral" => Observed::Neutral,
        _ => return None,
    };
    let c = v.get("confidence")?.as_f64()?;
    (0.0..=1.0).contains(&c).then_some((label, c as f32))
}

pub fn summary_messages(
    intent: &str,
    focused_min: u32,
    mean_d: f64,
    blocks: u32,
) -> Vec<(&'static str, String)> {
    let user = serde_json::json!({ "intent": intent, "focusedMinutes": focused_min, "meanDrift0to1": (mean_d * 100.0).round() / 100.0, "blocks": blocks });
    vec![
        ("system", SUMMARY_SYSTEM.into()),
        ("user", user.to_string()),
    ]
}

/// Accept a summary only if it looks like one sentence of prose.
pub fn clean_summary(text: &str) -> Option<String> {
    let t = text.trim().trim_matches('"').trim();
    let ok = !t.is_empty() && t.len() <= 160 && !t.contains('\n') && !t.contains('{');
    ok.then(|| t.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_strictly() {
        assert_eq!(
            parse_verdict(r#"{"label":"off_task","confidence":0.9}"#),
            Some((Observed::OffTask, 0.9))
        );
        assert_eq!(
            parse_verdict("```json\n{\"label\":\"neutral\",\"confidence\":0.5}\n```"),
            Some((Observed::Neutral, 0.5))
        );
        assert_eq!(
            parse_verdict(r#"Sure! {"label":"on_task","confidence":1}"#),
            None
        );
        assert_eq!(parse_verdict(r#"{"label":"maybe","confidence":0.5}"#), None);
        assert_eq!(parse_verdict(r#"{"label":"on_task","confidence":3}"#), None);
        assert_eq!(parse_verdict(""), None);
    }

    #[test]
    fn local_only_strips_title_and_domain() {
        let i = JudgeInput {
            intent: "tax return".into(),
            app: "chrome.exe".into(),
            domain: Some("bank.com".into()),
            title: "Account 1234".into(),
        };
        let m = judge_messages(&i, false);
        assert!(!m[1].1.contains("1234") && !m[1].1.contains("bank.com"));
        assert!(judge_messages(&i, true)[1].1.contains("bank.com"));
    }

    #[test]
    fn summaries_are_one_line() {
        assert_eq!(
            clean_summary("\"You shipped the fix.\""),
            Some("You shipped the fix.".into())
        );
        assert_eq!(clean_summary("a\nb"), None);
    }
}
