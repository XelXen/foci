//! Provider-agnostic AI boundary.
//!
//! The LLM is an intent interpreter only. Every side effect goes through
//! `tools::execute`, which validates the tool name and arguments against the
//! allowlist below and calls deterministic services. Remote completion is not
//! wired to a live endpoint in this build; `RemoteProvider` reports that
//! honestly instead of pretending to answer.

pub mod provider;
pub mod tools;

use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiStatus {
    /// True only when a provider is actually able to complete requests.
    pub configured: bool,
    pub provider: String,
    pub model: Option<String>,
    /// Plain-language disclosure shown in the panel before anything is sent.
    pub disclosure: String,
}

pub fn status() -> AiStatus {
    AiStatus {
        configured: false,
        provider: "none".into(),
        model: None,
        disclosure:
            "No AI provider is connected. Tasks, timers, reminders, stats and the garden all work offline."
                .into(),
    }
}
