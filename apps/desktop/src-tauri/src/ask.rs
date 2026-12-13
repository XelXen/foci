//! Ask: one text box in the panel. Quick commands are parsed locally (always
//! available); anything else goes to the assistant model if AI is on. The
//! model only *proposes* actions; they are validated in foci-ai and applied here.

use crate::commands::{Shared, broadcast, lock};
use crate::runtime::Runtime;
use foci_ai::{Action, AskReply};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use tauri::{AppHandle, State};

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct AskResult {
    pub reply: String,
    /// What foci did, one short line per action.
    pub done: Vec<String>,
    /// "quick" (parsed locally), "ai" or "help".
    pub source: String,
}

const HELP: &str = "I can start a session (\"start 25 min on the report\"), take a break, end the session, park a thought (\"park: email Sam\"), set an alarm (\"remind me in 10 min to stretch\") or change your daily goal. Turn on AI in Settings for anything else.";

/// What the assistant may see: numbers and the user's own intent, never window titles.
pub fn context(r: &Runtime) -> Value {
    let s = r.state();
    json!({
        "focusedTodayMin": (s.today.focused_ms / 60_000.0).round(),
        "dailyGoalMin": s.today.target_minutes,
        "sessionsToday": s.today.sessions,
        "streakDays": s.today.streak_days,
        "session": s.session.as_ref().map(|x| json!({
            "intent": x.intent,
            "focusedMin": (x.focused_ms / 60_000.0).round(),
            "blocksDone": x.blocks_done,
            "drift": (x.mean_d * 100.0).round() / 100.0,
        })),
        "alarms": s.alarms.len(),
    })
}

fn apply(app: &AppHandle, rt: &Shared, actions: &[Action]) -> Vec<String> {
    let mut done = Vec::new();
    for a in actions {
        let line = match a {
            Action::StartSession { intent, minutes } => {
                let mut r = lock(rt);
                r.start_session(intent.clone(), *minutes, None);
                let m = minutes.unwrap_or(r.settings.work_minutes);
                format!("Started {m} min on {intent}")
            }
            Action::StartBreak { minutes } => {
                let mut r = lock(rt);
                if r.state().session.is_none() {
                    "No session to break from".into()
                } else {
                    crate::commands_deep::emit_hatch(app, r.start_break(*minutes));
                    format!("Break, {} min", minutes.unwrap_or(r.settings.break_minutes))
                }
            }
            Action::EndSession => {
                let ended = lock(rt).end_session();
                match ended {
                    Some((recap, id)) => {
                        crate::ai_service::summarize_session(app, id, recap.clone());
                        format!(
                            "Ended: {} min focused",
                            (recap.focused_ms / 60_000.0).round()
                        )
                    }
                    None => "No session running".into(),
                }
            }
            Action::ParkThought { text } => {
                let r = lock(rt);
                match r.store.park(text, r.unix_now()) {
                    Ok(_) => format!("Parked “{text}”"),
                    Err(_) => "Could not park that".into(),
                }
            }
            Action::AddAlarm { label, in_minutes } => {
                let r = lock(rt);
                let at = r.unix_now() + (in_minutes * 60_000.0) as i64;
                match r.store.add_alarm(at, label) {
                    Ok(_) => format!("Alarm in {} min: {label}", in_minutes.round()),
                    Err(_) => "Could not set the alarm".into(),
                }
            }
            Action::SetDailyTarget { minutes } => {
                let mut r = lock(rt);
                let mut s = r.settings.clone();
                s.daily_target_minutes = *minutes;
                r.save_settings(s);
                format!("Daily goal: {} h {} min", minutes / 60, minutes % 60)
            }
        };
        done.push(line);
    }
    broadcast(app, rt);
    done
}

#[tauri::command]
pub async fn ask(app: AppHandle, rt: State<'_, Shared>, text: String) -> Result<AskResult, String> {
    let rt: Shared = rt.inner().clone();
    let text = text.trim().to_string();
    if text.is_empty() {
        return Ok(AskResult {
            reply: HELP.into(),
            done: vec![],
            source: "help".into(),
        });
    }
    let (reply, source): (Option<AskReply>, &str) = if let Some(q) = foci_ai::quick_parse(&text) {
        (Some(q), "quick")
    } else if lock(&rt).ai_ready {
        let ctx = context(&lock(&rt));
        let answer =
            tauri::async_runtime::spawn_blocking(move || crate::ai_service::ask(text, ctx))
                .await
                .map_err(|e| e.to_string())?;
        (answer, "ai")
    } else {
        (None, "help")
    };
    let Some(reply) = reply else {
        let msg = if source == "ai" {
            "The assistant didn't answer; try a quick command."
        } else {
            HELP
        };
        return Ok(AskResult {
            reply: msg.into(),
            done: vec![],
            source: "help".into(),
        });
    };
    let done = apply(&app, &rt, &reply.actions);
    Ok(AskResult {
        reply: reply.reply,
        done,
        source: source.into(),
    })
}
