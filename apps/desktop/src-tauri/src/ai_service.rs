//! The AI worker: one thread, one queue. Every job has a deterministic
//! fallback, so with AI off (or failing) foci behaves the same minus nuance.
//!
//! - Judge: windows whose title the words alone could not place. Only the newest
//!   pending one is judged (older ones are already stale), once per goal. A window
//!   the model could not answer is asked again after a minute.
//! - Summary: one line per session, for the history. Without AI there is none.

use crate::commands::{NoticeKind, Shared, lock, publish, say};
use crate::model::{AiProvider, SessionRecap, Settings};
use crate::runtime::JudgeRequest;
use foci_ai::{Endpoint, HttpTransport, JudgeInput, Role, Router, RoutingFile};
use foci_core::{Observed, Signature};
use std::sync::mpsc::{Receiver, Sender, channel};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager};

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

pub fn judge(req: JudgeRequest) {
    send(Job::Judge(req));
}

pub fn summarize_session(session_id: i64, recap: SessionRecap) {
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

/// What the judge said lately, by goal and window, so that a goal that is used
/// again needs no new questions. One it could not answer is asked again after a
/// minute (the router's breaker still limits calls).
#[derive(Default)]
struct Judged(Vec<(String, Signature, Answer)>);

/// The verdict, or when the judge failed to give one.
type Answer = Result<Observed, Instant>;

impl Judged {
    const RETRY: Duration = Duration::from_secs(60);

    /// What to go by without asking: a verdict, or nothing because it just failed.
    /// `None` when the judge should be asked.
    fn recall(&self, goal: &str, sig: &Signature, now: Instant) -> Option<Option<Observed>> {
        let (.., answer) = self.0.iter().find(|(g, s, _)| g == goal && s == sig)?;
        match answer {
            Ok(label) => Some(Some(*label)),
            Err(at) => (now.duration_since(*at) < Self::RETRY).then_some(None),
        }
    }

    fn note(&mut self, goal: &str, sig: &Signature, answer: Answer) {
        self.0.retain(|(g, s, _)| g != goal || s != sig);
        self.0.push((goal.to_string(), sig.clone(), answer));
        if self.0.len() > 200 {
            drop(self.0.remove(0));
        }
    }
}

fn worker(app: AppHandle, rx: Receiver<Job>) {
    let rt = app.state::<Shared>().inner().clone();
    let mut router: Option<Router> = None;
    let mut warned = false;
    let mut judged = Judged::default();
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
                    judged = Judged::default();
                    lock(&rt).ai_ready = router.is_some();
                    tracing::info!("ai: {}", if router.is_some() { "ready" } else { "off" });
                    publish(&app, &rt);
                }
                Job::Judge(req) if Some(i) == newest_judge => {
                    let known = judged.recall(&req.goal, &req.signature, Instant::now());
                    let Some(r) = router.as_ref().filter(|_| known.is_none()) else {
                        lock(&rt).on_verdict(&req, known.flatten());
                        publish(&app, &rt);
                        continue;
                    };
                    let (local_only, hide_titles) = {
                        let r = lock(&rt);
                        (r.settings.ai.local_only, r.settings.redact_titles)
                    };
                    // "Hide window titles" also keeps them out of AI requests.
                    let send_title = !hide_titles && (!local_only || r.endpoint().is_local());
                    let input = JudgeInput {
                        intent: req.goal.clone(),
                        app: req.window.app.clone(),
                        domain: req.window.domain.clone(),
                        title: req.window.title.clone(),
                    };
                    let label = r
                        .chat(
                            Role::Judge,
                            &foci_ai::judge_messages(&input, send_title),
                            40,
                        )
                        .ok()
                        .and_then(|t| foci_ai::parse_verdict(&t))
                        .map(|(label, _)| label);
                    if label.is_none() && r.circuit_open() && !warned {
                        warned = true;
                        say(
                            &app,
                            NoticeKind::Trouble,
                            "AI is not answering",
                            "foci decides without it for now.",
                        );
                    }
                    let answer = label.ok_or_else(Instant::now);
                    judged.note(&req.goal, &req.signature, answer);
                    lock(&rt).on_verdict(&req, label);
                    publish(&app, &rt);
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
                    let Some(r) = &router else { continue };
                    let msgs = foci_ai::summary_messages(
                        &recap.intent,
                        (recap.focused_ms / 60_000.0).round() as u32,
                        recap.mean_d,
                        recap.blocks,
                    );
                    let line = r.chat(Role::Summary, &msgs, 60).ok();
                    if let Some(line) = line.and_then(|t| foci_ai::clean_summary(&t))
                        && let Err(e) = lock(&rt).store.set_session_summary(id, &line)
                    {
                        tracing::warn!("summary not saved: {e}");
                    }
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_answer_stands_for_its_goal_and_a_failure_for_a_minute() {
        let (t0, sig) = (Instant::now(), Signature("chrome.exe|example.com|".into()));
        let mut j = Judged::default();
        assert_eq!(j.recall("essay", &sig, t0), None, "ask");
        j.note("essay", &sig, Err(t0));
        let soon = t0 + Duration::from_secs(5);
        assert_eq!(j.recall("essay", &sig, soon), Some(None), "not again yet");
        assert_eq!(j.recall("essay", &sig, t0 + Judged::RETRY), None);
        j.note("essay", &sig, Ok(Observed::OffTask));
        let later = t0 + Duration::from_secs(3600);
        let said = Some(Some(Observed::OffTask));
        assert_eq!(j.recall("essay", &sig, later), said);
        assert_eq!(j.recall("taxes", &sig, later), None, "only for its goal");
    }
}
