// The provider seam is intentionally exercised by tests only: remote transport is
// not wired yet, so the compiler cannot see a production call site. Keep the
// types honest here instead of spreading `allow` attributes through the module.
#![allow(dead_code)]

use serde::{Deserialize, Serialize};

use crate::core::{CoreError, Result};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompletionRequest {
    pub system: String,
    pub user: String,
    pub max_tokens: u32,
    /// True when the request includes user-authorised screen content.
    pub includes_screen: bool,
    /// True when the content leaves the device for a hosted provider.
    pub remote: bool,
}

#[derive(Debug, Clone)]
pub struct Completion {
    pub text: String,
}

/// The seam a future local model, BYOK endpoint, or licensed deployment plugs
/// into. Capabilities are data; nothing assumes GPT-style tool semantics.
pub trait ChatProvider {
    fn id(&self) -> &'static str;
    fn supports_vision(&self) -> bool;
    fn complete(&self, request: &CompletionRequest) -> Result<Completion>;
}

/// Deterministic provider used by tests and offline mode.
pub struct MockProvider {
    pub reply: String,
}

impl MockProvider {
    pub fn new(reply: impl Into<String>) -> Self {
        MockProvider {
            reply: reply.into(),
        }
    }
}

impl ChatProvider for MockProvider {
    fn id(&self) -> &'static str {
        "mock"
    }

    fn supports_vision(&self) -> bool {
        false
    }

    fn complete(&self, _request: &CompletionRequest) -> Result<Completion> {
        Ok(Completion {
            text: self.reply.clone(),
        })
    }
}

/// Placeholder for an OpenAI-compatible endpoint. It deliberately fails with an
/// actionable message until a transport and key storage are implemented; a
/// silent fake answer would be worse than an honest error.
pub struct RemoteProvider {
    pub base_url: Option<String>,
    pub model: Option<String>,
}

impl ChatProvider for RemoteProvider {
    fn id(&self) -> &'static str {
        "openai_compatible"
    }

    fn supports_vision(&self) -> bool {
        false
    }

    fn complete(&self, _request: &CompletionRequest) -> Result<Completion> {
        Err(CoreError::Conflict(
            "Remote AI is not connected in this build. Local tools still work.".into(),
        ))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn request() -> CompletionRequest {
        CompletionRequest {
            system: "be brief".into(),
            user: "hi".into(),
            max_tokens: 64,
            includes_screen: false,
            remote: false,
        }
    }

    #[test]
    fn mock_provider_is_deterministic() {
        let provider = MockProvider::new("{\"intent\":\"none\"}");
        assert_eq!(
            provider.complete(&request()).unwrap().text,
            "{\"intent\":\"none\"}"
        );
    }

    #[test]
    fn remote_provider_reports_unavailable_instead_of_faking() {
        let provider = RemoteProvider {
            base_url: None,
            model: None,
        };
        assert!(provider.complete(&request()).is_err());
    }
}
