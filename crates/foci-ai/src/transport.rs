//! The network edge. `HttpTransport` is the real one; `Vcr` replays recordings.

use crate::{AiError, Endpoint, Result};
use serde_json::Value;
use std::collections::VecDeque;
use std::sync::Mutex;
use std::time::Duration;

#[derive(Debug, Clone, PartialEq)]
pub struct Reply {
    pub status: u16,
    pub body: String,
}

pub trait Transport: Send + Sync {
    /// POST `body` as JSON to `{base_url}{path}`.
    fn post(&self, ep: &Endpoint, path: &str, body: &Value, timeout: Duration) -> Result<Reply>;
}

pub struct HttpTransport {
    client: reqwest::blocking::Client,
}

impl HttpTransport {
    pub fn new() -> Result<Self> {
        let client = reqwest::blocking::Client::builder()
            .user_agent(concat!("foci/", env!("CARGO_PKG_VERSION")))
            .connect_timeout(Duration::from_secs(5))
            .build()
            .map_err(|e| AiError::Network(e.to_string()))?;
        Ok(Self { client })
    }
}

impl Transport for HttpTransport {
    fn post(&self, ep: &Endpoint, path: &str, body: &Value, timeout: Duration) -> Result<Reply> {
        let url = format!("{}{}", ep.base_url.trim_end_matches('/'), path);
        let mut req = self.client.post(url).json(body).timeout(timeout);
        if let Some(k) = &ep.key {
            req = req.bearer_auth(k);
        }
        // Never log the body: it can contain window titles.
        let resp = req
            .send()
            .map_err(|e| AiError::Network(e.without_url().to_string()))?;
        let status = resp.status().as_u16();
        let body = resp
            .text()
            .map_err(|e| AiError::Network(e.without_url().to_string()))?;
        Ok(Reply { status, body })
    }
}

/// Replays canned replies in order and records what was asked (for asserting
/// what left the machine). Out of tape = network error.
#[derive(Default)]
pub struct Vcr {
    tape: Mutex<VecDeque<Result<Reply>>>,
    pub sent: Mutex<Vec<(String, Value)>>,
}

impl Vcr {
    pub fn new(tape: impl IntoIterator<Item = Result<Reply>>) -> Self {
        Self {
            tape: Mutex::new(tape.into_iter().collect()),
            sent: Mutex::new(Vec::new()),
        }
    }

    /// An OpenAI-style chat completion whose message content is `content`.
    pub fn chat(content: &str) -> Result<Reply> {
        let body = serde_json::json!({ "choices": [{ "message": { "role": "assistant", "content": content } }] });
        Ok(Reply {
            status: 200,
            body: body.to_string(),
        })
    }

    pub fn status(code: u16) -> Result<Reply> {
        Ok(Reply {
            status: code,
            body: String::new(),
        })
    }
}

impl Transport for Vcr {
    fn post(&self, _ep: &Endpoint, _path: &str, body: &Value, _timeout: Duration) -> Result<Reply> {
        let model = body
            .get("model")
            .and_then(Value::as_str)
            .unwrap_or_default()
            .to_string();
        self.sent
            .lock()
            .unwrap_or_else(|p| p.into_inner())
            .push((model, body.clone()));
        self.tape
            .lock()
            .unwrap_or_else(|p| p.into_inner())
            .pop_front()
            .unwrap_or_else(|| Err(AiError::Network("tape ended".into())))
    }
}
