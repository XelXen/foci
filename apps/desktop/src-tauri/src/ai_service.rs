//! The AI worker: one thread, one queue. Every job has a deterministic
//! fallback, so with AI off (or failing) foci behaves the same minus nuance.
//!
//! - Judge: answers unknown windows. Duplicate signatures are dropped and only
//!   the newest pending window is judged (older ones are already stale). A
//!   window the model could not answer is asked again after a minute.
//! - Summary: a one-line recap per session. A deterministic line is saved
//!   first; the model may replace it.

use crate::commands::{Notice, Shared, StateUpdated, lock};
use crate::model::{AiProvider, SessionRecap, Settings};
use crate::runtime::JudgeRequest;
use foci_ai::{Endpoint, HttpTransport, JudgeInput, Role, Router, RoutingFile};
use foci_core::{Signature, Source, Verdict};
use std::sync::mpsc::{Receiver, Sender, channel};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager};
use tauri_specta::Event;

enum Job {
    Judge(JudgeRequest),
    Summary(i64, SessionRecap),
    Ask(String, serde_json::Value, Sender<Option<foci_ai::AskReply>>),
    Reconfigure,
}

static QUEUE: OnceLock<Mutex<Sender<Job>>> = OnceLock::new();
const KEYRING_SERVICE: &str = "foci";

fn send(job: Job) {
    if let Some(q) = QUEUE.get() {
        let _ = q.lock().unwrap_or_else(|p| p.into_inner()).send(job);
    }
}

pub fn judge(_app: &AppHandle, req: JudgeRequest) {
    send(Job::Judge(req));
}

pub fn summarize_session(_app: &AppHandle, session_id: i64, recap: SessionRecap) {
    send(Job::Summary(session_id, recap));
}

/// Blocking: ask the assistant (call from a blocking thread). `None` when AI
/// is off, unreachable or the reply was invalid; gives up after 20 s.
pub fn ask(text: String, context: serde_json::Value) -> Option<foci_ai::AskReply> {
    let (tx, rx) = channel();
    send(Job::Ask(text, context, tx));
    rx.recv_timeout(std::time::Duration::from_secs(20))
        .ok()
        .flatten()
}

/// Settings changed (or startup): rebuild the router.
pub fn reconfigure(app: &AppHandle) {
    if QUEUE.get().is_none() {
        let (tx, rx) = channel();
        if QUEUE.set(Mutex::new(tx)).is_ok() {
            let app = app.clone();
            std::thread::Builder::new()
                .name("foci-ai".into())
                .spawn(move || worker(app, rx))
                .map_err(|e| tracing::error!("ai thread: {e}"))
                .ok();
        }
    }
    send(Job::Reconfigure);
}

/// Store the API key for a provider in the OS keychain (empty = forget it).
pub fn set_key(provider: AiProvider, key: &str) -> Result<(), String> {
    let entry =
        keyring::Entry::new(KEYRING_SERVICE, provider_name(provider)).map_err(|e| e.to_string())?;
    if key.trim().is_empty() {
        match entry.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(e) => Err(e.to_string()),
        }
    } else {
        entry.set_password(key.trim()).map_err(|e| e.to_string())
    }
}

pub fn has_key(provider: AiProvider) -> bool {
    key_for(provider).is_some()
}

fn provider_name(p: AiProvider) -> &'static str {
    match p {
        AiProvider::Off => "off",
        AiProvider::Nim => "nim",
        AiProvider::Local => "local",
        AiProvider::Custom => "custom",
    }
}

/// Keychain first, then environment (`FOCI_AI_KEY`, or `NVIDIA_API_KEY` for NIM).
fn key_for(p: AiProvider) -> Option<String> {
    let from_keyring = keyring::Entry::new(KEYRING_SERVICE, provider_name(p))
        .ok()
        .and_then(|e| e.get_password().ok());
    from_keyring
        .or_else(|| std::env::var("FOCI_AI_KEY").ok())
        .or_else(|| {
            (p == AiProvider::Nim)
                .then(|| std::env::var("NVIDIA_API_KEY").ok())
                .flatten()
        })
        .filter(|k| !k.trim().is_empty())
}

fn build_router(s: &Settings) -> Option<Router> {
    if s.ai.provider == AiProvider::Off {
        return None;
    }
    let file = RoutingFile::parse(include_str!("../../../../config/model-routing.json"))
        .unwrap_or_default();
    let mut routing = file.provider(provider_name(s.ai.provider));
    if !s.ai.base_url.trim().is_empty() {
        routing.base_url = s.ai.base_url.trim().to_string();
    }
    if !s.ai.judge_model.trim().is_empty() {
        routing.judge.insert(0, s.ai.judge_model.trim().to_string());
    }
    if !s.ai.assistant_model.trim().is_empty() {
        routing
            .assistant
            .insert(0, s.ai.assistant_model.trim().to_string());
    }
    if routing.base_url.is_empty() || routing.judge.is_empty() {
        tracing::info!(
            "ai: provider {:?} has no endpoint or models; staying offline",
            s.ai.provider
        );
        return None;
    }
    let key = key_for(s.ai.provider);
    let endpoint = Endpoint {
        base_url: routing.base_url.clone(),
        key,
    };
    if endpoint.key.is_none() && !endpoint.is_local() {
        tracing::info!("ai: no key for {:?}; staying offline", s.ai.provider);
        return None;
    }
    let transport = HttpTransport::new()
        .map_err(|e| tracing::warn!("ai transport: {e}"))
        .ok()?;
    Some(Router::new(endpoint, routing, Box::new(transport)))
}

/// Deterministic, always-available session line.
pub fn fallback_summary(r: &SessionRecap) -> String {
    let min = (r.focused_ms / 60_000.0).round() as u32;
    let steadiness = match r.mean_d {
        d if d < 0.1 => "steady",
        d if d < 0.3 => "mostly steady",
        d if d < 0.55 => "with some drifting",
        _ => "with a lot of drifting",
    };
    format!(
        "{min} min on {}, {steadiness}.",
        r.intent.trim().trim_end_matches('.')
    )
}

/// Windows judged lately. An answered one is not asked again; a failed one
/// may be asked again after a minute (the router's breaker still limits calls).
#[derive(Default)]
struct Judged(Vec<(Signature, Option<Instant>)>);

impl Judged {
    const RETRY: Duration = Duration::from_secs(60);

    fn skip(&self, sig: &Signature, now: Instant) -> bool {
        self.0.iter().any(|(s, failed)| {
            s == sig && failed.is_none_or(|t| now.duration_since(t) < Self::RETRY)
        })
    }

    fn note(&mut self, sig: Signature, answered: bool, now: Instant) {
        self.0.retain(|(s, _)| s != &sig);
        self.0.push((sig, (!answered).then_some(now)));
        if self.0.len() > 64 {
            self.0.remove(0);
        }
    }
}

fn worker(app: AppHandle, rx: Receiver<Job>) {
    let rt = app.state::<Shared>().inner().clone();
    let mut router: Option<Router> = None;
    let mut warned = false;
    let mut judged_recently = Judged::default();
    while let Ok(first) = rx.recv() {
        // Drain: keep only the newest judge request, but every summary/reconfigure.
        let mut jobs = vec![first];
        jobs.extend(rx.try_iter());
        let newest_judge = jobs.iter().rposition(|j| matches!(j, Job::Judge(_)));
        for (i, job) in jobs.into_iter().enumerate() {
            match job {
                Job::Reconfigure => {
                    let settings = lock(&rt).settings.clone();
                    router = build_router(&settings);
                    warned = false;
                    judged_recently = Judged::default();
                    lock(&rt).ai_ready = router.is_some();
                    tracing::info!("ai: {}", if router.is_some() { "ready" } else { "off" });
                    let state = lock(&rt).state();
                    let _ = StateUpdated { state }.emit(&app);
                }
                Job::Judge(req) if Some(i) == newest_judge => {
                    let Some(r) = &router else { continue };
                    if judged_recently.skip(&req.signature, Instant::now()) {
                        continue;
                    }
                    let (local_only, hide_titles) = {
                        let r = lock(&rt);
                        (r.settings.ai.local_only, r.settings.redact_titles)
                    };
                    // "Hide window titles" also keeps them out of AI requests.
                    let send_title = !hide_titles && (!local_only || r.endpoint().is_local());
                    let input = JudgeInput {
                        intent: req.intent.clone(),
                        app: req.window.app.clone(),
                        domain: req.window.domain.clone(),
                        title: req.window.title.clone(),
                    };
                    let verdict = r
                        .chat(
                            Role::Judge,
                            &foci_ai::judge_messages(&input, send_title),
                            40,
                        )
                        .ok()
                        .and_then(|t| foci_ai::parse_verdict(&t))
                        .map(|(label, confidence)| Verdict {
                            label,
                            confidence,
                            source: Source::Judge,
                        });
                    if verdict.is_none() && r.circuit_open() && !warned {
                        warned = true;
                        let _ = Notice {
                            kind: "ai".into(),
                            text: "AI is unreachable; using built-in rules for now.".into(),
                        }
                        .emit(&app);
                    }
                    judged_recently.note(req.signature.clone(), verdict.is_some(), Instant::now());
                    lock(&rt).on_verdict(req.signature, verdict);
                    let state = lock(&rt).state();
                    let _ = StateUpdated { state }.emit(&app);
                }
                Job::Judge(_) => {}
                Job::Ask(text, context, reply) => {
                    let answer = router.as_ref().and_then(|r| {
                        r.chat(
                            Role::Assistant,
                            &foci_ai::ask_messages(&context, &text),
                            300,
                        )
                        .ok()
                        .and_then(|t| foci_ai::parse_ask(&t))
                    });
                    let _ = reply.send(answer);
                }
                Job::Summary(id, recap) => {
                    let mut line = fallback_summary(&recap);
                    if let Some(r) = &router {
                        let msgs = foci_ai::summary_messages(
                            &recap.intent,
                            (recap.focused_ms / 60_000.0).round() as u32,
                            recap.mean_d,
                            recap.blocks,
                        );
                        if let Some(s) = r
                            .chat(Role::Summary, &msgs, 60)
                            .ok()
                            .and_then(|t| foci_ai::clean_summary(&t))
                        {
                            line = s;
                        }
                    }
                    if let Err(e) = lock(&rt).store.set_session_summary(id, &line) {
                        tracing::warn!("summary not saved: {e}");
                    }
                    let state = lock(&rt).state();
                    let _ = StateUpdated { state }.emit(&app);
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fallback_summary_reads_well() {
        let r = SessionRecap {
            intent: "Fix the login bug.".into(),
            focused_ms: 50.0 * 60_000.0,
            mean_d: 0.05,
            quality: 47.0,
            blocks: 1,
        };
        assert_eq!(fallback_summary(&r), "50 min on Fix the login bug, steady.");
    }

    #[test]
    fn a_failed_judgement_is_asked_again_after_a_minute() {
        let (t0, sig) = (Instant::now(), Signature("chrome.exe|example.com|".into()));
        let mut j = Judged::default();
        j.note(sig.clone(), false, t0);
        assert!(j.skip(&sig, t0 + Duration::from_secs(5)));
        assert!(!j.skip(&sig, t0 + Judged::RETRY));
        j.note(sig.clone(), true, t0 + Judged::RETRY);
        assert!(
            j.skip(&sig, t0 + Duration::from_secs(3600)),
            "an answer stands"
        );
    }
}
