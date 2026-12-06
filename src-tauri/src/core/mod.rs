pub mod error;
pub mod focus;
pub mod garden;
pub mod session;
pub mod stats;
pub mod task;

pub use error::{CoreError, Result};

/// Milliseconds since the Unix epoch for "now".
pub fn now_ms() -> i64 {
    chrono::Utc::now().timestamp_millis()
}
