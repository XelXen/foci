//! Commands around a focus session, and what "it's work" means.

use crate::commands::{Shared, broadcast, lock};
use crate::model::{CorrectionView, GoalView, SessionRecap};
use crate::sessions::Finished;
use foci_core::Observed;
use tauri::{AppHandle, State};

/// A session ended, by whatever way: show what hatched and have it summed up.
pub fn announce_end(app: &AppHandle, ended: Option<Finished>) -> Option<SessionRecap> {
    let Finished { recap, hatch } = ended?;
    crate::commands_deep::emit_hatch(app, hatch);
    if let Some(id) = recap.id {
        crate::ai_service::summarize_session(id as i64, recap.clone());
    }
    Some(recap)
}

/// How foci reads a goal, while it is being typed.
#[tauri::command]
pub fn read_goal(rt: State<'_, Shared>, text: String) -> GoalView {
    lock(&rt).read_goal(&text)
}

#[tauri::command]
pub fn start_session(
    app: AppHandle,
    rt: State<'_, Shared>,
    intent: String,
    minutes: Option<u32>,
    task: Option<f64>,
) {
    let before = lock(&rt).start_session(&intent, minutes, task.map(|t| t as i64));
    announce_end(&app, before);
    broadcast(&app, &rt);
}

#[tauri::command]
pub fn end_session(app: AppHandle, rt: State<'_, Shared>) -> Option<SessionRecap> {
    let ended = lock(&rt).end_session();
    let recap = announce_end(&app, ended);
    broadcast(&app, &rt);
    recap
}

/// The recap has been looked at.
#[tauri::command]
pub fn dismiss_recap(app: AppHandle, rt: State<'_, Shared>) {
    lock(&rt).dismiss_recap();
    broadcast(&app, &rt);
}

#[tauri::command]
pub fn start_break(app: AppHandle, rt: State<'_, Shared>, minutes: Option<u32>) {
    let hatch = lock(&rt).start_break(minutes);
    crate::commands_deep::emit_hatch(&app, hatch);
    broadcast(&app, &rt);
}

/// The next work block, now.
#[tauri::command]
pub fn resume_work(app: AppHandle, rt: State<'_, Shared>, minutes: Option<u32>) {
    let hatch = lock(&rt).resume_work(minutes);
    crate::commands_deep::emit_hatch(&app, hatch);
    broadcast(&app, &rt);
}

/// Give the running block or break more minutes, or (negative) fewer.
#[tauri::command]
pub fn extend_block(app: AppHandle, rt: State<'_, Shared>, minutes: i32) {
    lock(&rt).extend(minutes.clamp(-180, 180));
    broadcast(&app, &rt);
}

/// "You were away 24 min. Was that work?"
#[tauri::command]
pub fn answer_away(app: AppHandle, rt: State<'_, Shared>, was_work: bool) {
    lock(&rt).answer_away(was_work);
    broadcast(&app, &rt);
}

/// One tap about the window in front: "it's work" / "not work". Returns what foci
/// learned from it, if the place has a name.
#[tauri::command]
pub fn correct_activity(
    app: AppHandle,
    rt: State<'_, Shared>,
    label: Observed,
) -> Option<CorrectionView> {
    let said = lock(&rt).correct(label);
    broadcast(&app, &rt);
    said
}

/// Everything you have told foci about places, newest first.
#[tauri::command]
pub fn corrections(rt: State<'_, Shared>) -> Vec<CorrectionView> {
    lock(&rt).corrections()
}

/// For goals like `goal`, or for every goal (`None`).
#[tauri::command]
pub fn set_correction(
    app: AppHandle,
    rt: State<'_, Shared>,
    place: String,
    goal: Option<String>,
    label: Observed,
) -> Vec<CorrectionView> {
    let all = {
        let mut r = lock(&rt);
        r.set_correction(&place, goal, label);
        r.corrections()
    };
    broadcast(&app, &rt);
    all
}

#[tauri::command]
pub fn remove_correction(
    app: AppHandle,
    rt: State<'_, Shared>,
    place: String,
    goal: Option<String>,
) -> Vec<CorrectionView> {
    let all = {
        let mut r = lock(&rt);
        r.remove_correction(&place, goal);
        r.corrections()
    };
    broadcast(&app, &rt);
    all
}
