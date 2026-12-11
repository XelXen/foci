//! Picks a model per role, enforces rate and breaker, falls back down the list.

use crate::guard::{Breaker, RateLimiter};
use crate::transport::Transport;
use crate::{AiError, Endpoint, Result};
use serde::Deserialize;
use serde_json::{Value, json};
use std::collections::{BTreeMap, HashSet};
use std::sync::Mutex;
use std::time::{Duration, Instant};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Role {
    Judge,
    Summary,
    Assistant,
}

#[derive(Debug, Clone, Default, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct Routing {
    pub base_url: String,
    pub rpm: u32,
    pub judge: Vec<String>,
    pub summary: Vec<String>,
    /// Ask; falls back to the summary list when empty.
    pub assistant: Vec<String>,
}

/// `config/model-routing.json`: provider name → routing.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct RoutingFile(pub BTreeMap<String, Value>);

impl RoutingFile {
    pub fn parse(text: &str) -> serde_json::Result<Self> {
        serde_json::from_str(text)
    }

    pub fn provider(&self, name: &str) -> Routing {
        self.0
            .get(name)
            .and_then(|v| serde_json::from_value(v.clone()).ok())
            .unwrap_or_default()
    }
}

struct State {
    limiter: RateLimiter,
    breaker: Breaker,
    /// Models that 404'd: skipped for the rest of the session.
    dead: HashSet<String>,
}

pub struct Router {
    endpoint: Endpoint,
    routing: Routing,
    transport: Box<dyn Transport>,
    state: Mutex<State>,
    timeout: Duration,
}

impl Router {
    pub fn new(endpoint: Endpoint, routing: Routing, transport: Box<dyn Transport>) -> Self {
        let rpm = if routing.rpm == 0 { 30 } else { routing.rpm };
        Self {
            endpoint,
            routing,
            transport,
            state: Mutex::new(State {
                limiter: RateLimiter::new(rpm, 4),
                breaker: Breaker::new(3, Duration::from_secs(60)),
                dead: HashSet::new(),
            }),
            timeout: Duration::from_secs(8),
        }
    }

    pub fn endpoint(&self) -> &Endpoint {
        &self.endpoint
    }

    fn models(&self, role: Role) -> &[String] {
        match role {
            Role::Judge => &self.routing.judge,
            Role::Summary => &self.routing.summary,
            Role::Assistant if self.routing.assistant.is_empty() => &self.routing.summary,
            Role::Assistant => &self.routing.assistant,
        }
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(|p| p.into_inner())
    }

    pub fn circuit_open(&self) -> bool {
        self.lock().breaker.is_open(Instant::now())
    }

    /// One chat completion; returns the assistant text.
    pub fn chat(&self, role: Role, messages: &[(&str, String)], max_tokens: u32) -> Result<String> {
        let models: Vec<String> = {
            let s = self.lock();
            self.models(role)
                .iter()
                .filter(|m| !s.dead.contains(*m))
                .cloned()
                .collect()
        };
        if models.is_empty() {
            return Err(AiError::NoModel);
        }
        let mut last = AiError::NoModel;
        for model in models {
            {
                let mut s = self.lock();
                let now = Instant::now();
                if !s.breaker.allows(now) {
                    return Err(AiError::CircuitOpen);
                }
                if !s.limiter.try_take(now) {
                    return Err(AiError::RateLimited);
                }
            }
            let body = json!({
                "model": model,
                "messages": messages.iter().map(|(r, c)| json!({ "role": r, "content": c })).collect::<Vec<_>>(),
                "max_tokens": max_tokens,
                "temperature": 0,
                "stream": false,
            });
            match self
                .transport
                .post(&self.endpoint, "/chat/completions", &body, self.timeout)
            {
                Ok(r) if r.status == 200 => {
                    let text = serde_json::from_str::<Value>(&r.body).ok().and_then(|v| {
                        v.pointer("/choices/0/message/content")
                            .and_then(Value::as_str)
                            .map(str::to_owned)
                    });
                    match text {
                        Some(t) if !t.trim().is_empty() => {
                            self.lock().breaker.success();
                            return Ok(t);
                        }
                        // Empty content (reasoning models) counts as a bad model, not an outage.
                        _ => last = AiError::BadReply,
                    }
                }
                Ok(r) if r.status == 404 || r.status == 400 => {
                    tracing::info!("model {model} unavailable ({}); skipping it", r.status);
                    self.lock().dead.insert(model);
                    last = AiError::Status(r.status);
                }
                Ok(r) if r.status == 429 => {
                    let mut s = self.lock();
                    s.limiter.back_off();
                    s.breaker.failure(Instant::now());
                    return Err(AiError::Status(429));
                }
                Ok(r) if r.status == 401 || r.status == 403 => {
                    // A bad key won't get better by trying other models.
                    self.lock().breaker.failure(Instant::now());
                    return Err(AiError::Status(r.status));
                }
                Ok(r) => {
                    self.lock().breaker.failure(Instant::now());
                    last = AiError::Status(r.status);
                }
                Err(e) => {
                    self.lock().breaker.failure(Instant::now());
                    last = e;
                }
            }
        }
        Err(last)
    }
}
