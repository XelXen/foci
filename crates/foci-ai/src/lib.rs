//! AI for foci: an OpenAI-compatible client with routing, rate limiting and a
//! circuit breaker, plus the two jobs foci asks of a model: judging a window
//! against the intent, and a one-line session summary.
//!
//! Everything is synchronous and runs on foci's AI worker thread. The network
//! sits behind [`Transport`], so tests replay recorded responses (VCR) and
//! never touch the network.

mod ask;
mod guard;
mod judge;
mod quick;
mod router;
mod times;
mod transport;

pub use ask::{ASK_SYSTEM, Action, AskReply, ask_messages, parse_ask};
pub use guard::{Breaker, RateLimiter};
pub use judge::{
    JUDGE_SYSTEM, JudgeInput, clean_summary, judge_messages, parse_verdict, summary_messages,
};
pub use quick::quick_parse;
pub use router::{Role, Router, Routing, RoutingFile};
pub use transport::{HttpTransport, Reply, Transport, Vcr};

#[derive(Debug, thiserror::Error, Clone, PartialEq)]
pub enum AiError {
    #[error("network: {0}")]
    Network(String),
    #[error("http {0}")]
    Status(u16),
    #[error("rate limited locally")]
    RateLimited,
    #[error("circuit open: too many recent failures")]
    CircuitOpen,
    #[error("no model configured for this role")]
    NoModel,
    #[error("unparseable reply")]
    BadReply,
    #[error("blocked by local-only mode")]
    LocalOnly,
}

pub type Result<T> = std::result::Result<T, AiError>;

/// Where requests go.
#[derive(Debug, Clone, PartialEq)]
pub struct Endpoint {
    pub base_url: String,
    pub key: Option<String>,
}

impl Endpoint {
    /// localhost / 127.x / ::1: titles may be sent even in local-only mode.
    pub fn is_local(&self) -> bool {
        let rest = self.base_url.split("://").nth(1).unwrap_or(&self.base_url);
        let host = rest.split(['/', ':']).next().unwrap_or("");
        let host = if rest.starts_with('[') {
            rest.split(']').next().unwrap_or("").trim_start_matches('[')
        } else {
            host
        };
        host == "localhost"
            || host.ends_with(".localhost")
            || host.starts_with("127.")
            || host == "::1"
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn local_endpoints() {
        let e = |u: &str| Endpoint {
            base_url: u.into(),
            key: None,
        };
        assert!(e("http://localhost:11434/v1").is_local());
        assert!(e("http://127.0.0.1:1234/v1").is_local());
        assert!(e("http://[::1]:8080/v1").is_local());
        assert!(!e("https://integrate.api.nvidia.com/v1").is_local());
        assert!(!e("https://localhost.evil.com/v1").is_local());
    }
}
