//! Ask: one text box in the panel. Quick commands are parsed locally (always
//! available); anything else goes to the assistant model if AI is on. The
//! model only *proposes* actions; they are validated in foci-ai and applied here.

use crate::commands::{Shared, broadcast, lock};
use crate::runtime::Runtime;
use chrono::{Local, TimeZone, Timelike};
use foci_ai::{Action, AskReply};
use foci_core::BlockKind;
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

const HELP: &str = "Try “start 25 min on the report”, “break 10 min” or “park: email Sam”. To ask anything else, turn on AI in Settings.";
const WHEN: &str =
    "When? For today, “remind me in 15 min to stretch” or “remind me at 5 pm to call Sam” work.";

/// "25 min", "3h", "1h 30m".
fn long(minutes: u32) -> String {
    match (minutes / 60, minutes % 60) {
        (0, m) => format!("{m} min"),
        (h, 0) => format!("{h}h"),
        (h, m) => format!("{h}h {m}m"),
    }
}

fn local(unix_ms: i64) -> chrono::DateTime<Local> {
    let at = Local.timestamp_millis_opt(unix_ms).single();
    at.unwrap_or_else(Local::now)
}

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
                let before = lock(rt).start_session(intent, *minutes, None);
                crate::commands_session::announce_end(app, before);
                let time = long(minutes.unwrap_or(lock(rt).settings.work_minutes));
                match intent.as_str() {
                    "" => format!("Started {time}"),
                    goal => format!("Started {time} on {goal}"),
                }
            }
            Action::StartBreak { minutes } => {
                let mut r = lock(rt);
                if r.tracker.session().is_none() {
                    "No session to break from".into()
                } else {
                    let hatch = r.start_break(*minutes);
                    crate::commands_deep::emit_hatch(app, hatch);
                    let time = long(minutes.unwrap_or(r.settings.break_minutes));
                    format!("Break, {time}")
                }
            }
            Action::ResumeWork => {
                let mut r = lock(rt);
                match r.tracker.session().map(|s| s.block.kind) {
                    None => "No session to go back to".into(),
                    Some(BlockKind::Work) => "You are at work already".into(),
                    Some(BlockKind::Break) => {
                        crate::commands_deep::emit_hatch(app, r.resume_work(None));
                        "Back to work".into()
                    }
                }
            }
            Action::Extend { minutes } => {
                let mut r = lock(rt);
                match r.tracker.session().map(|s| s.block.kind) {
                    None => "No session to add time to".into(),
                    Some(kind) => {
                        r.extend(*minutes as i32);
                        let what = match kind {
                            BlockKind::Work => "this block",
                            BlockKind::Break => "the break",
                        };
                        format!("{} more for {what}", long(*minutes))
                    }
                }
            }
            Action::EndSession => {
                let ended = lock(rt).end_session();
                match crate::commands_session::announce_end(app, ended) {
                    Some(recap) => {
                        let focused = long((recap.focused_ms / 60_000.0) as u32);
                        format!("Ended: {focused} focused")
                    }
                    None => "No session running".into(),
                }
            }
            Action::ParkThought { text } => {
                if lock(rt).park(text) {
                    format!("Parked “{text}”")
                } else {
                    "Could not park that".into()
                }
            }
            Action::AddAlarm { label, in_minutes } => {
                let r = lock(rt);
                let at = r.unix_now() + (in_minutes * 60_000.0) as i64;
                let when = if *in_minutes < 60.0 {
                    format!("in {} min", in_minutes.round())
                } else {
                    local(at).format("at %-H:%M").to_string()
                };
                match r.store.add_alarm(at, label) {
                    Ok(_) => format!("Reminder {when}: {label}"),
                    Err(_) => "Could not set the reminder".into(),
                }
            }
            Action::SetDailyTarget { minutes } => {
                let mut r = lock(rt);
                let mut s = r.settings.clone();
                s.daily_target_minutes = *minutes;
                r.save_settings(s);
                format!("Daily goal: {}", long(*minutes))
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
    let hint = if text.to_lowercase().starts_with("remind") {
        WHEN
    } else {
        HELP
    };
    let now = local(lock(&rt).unix_now()).num_seconds_from_midnight();
    let quick = foci_ai::quick_parse(&text, f64::from(now) / 60.0);
    let (reply, source): (Option<AskReply>, &str) = if let Some(action) = quick {
        // What was done says it all.
        let (reply, actions) = (String::new(), vec![action]);
        (Some(AskReply { reply, actions }), "quick")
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
            hint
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
