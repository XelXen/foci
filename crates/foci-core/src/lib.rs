//! foci-core: the pure domain of foci.
//!
//! Rule: nothing in this crate touches the OS, IO, the wall clock or a random
//! source. Time and randomness are injected through [`Clock`] and [`Rng`], which
//! is what makes the engine fully testable with simulated time.

pub mod activity;
pub mod block;
pub mod classify;
pub mod clock;
pub mod config;
pub mod dive;
pub mod drift;
pub mod engine;
pub mod goal;
pub mod places;
pub mod reef;
pub mod rng;
pub mod session;
pub mod state;
pub mod totals;
pub mod words;

pub use activity::{ActivityEvent, ActivityKind, WindowInfo};
pub use block::{ActiveSession, Block, BlockKind, CoreEvent, SessionSummary, Snapshot};
pub use classify::{Classifier, Correction, Signature, Verdict, Why};
pub use clock::{Clock, Millis, SimClock};
pub use config::{DriftConfig, FocusConfig, SessionConfig};
pub use engine::{Engine, Observed};
pub use goal::{Goal, Goals};
pub use places::{Place, Places};
pub use rng::{Rng, SplitMix64};
pub use session::Tracker;
pub use state::{ActivityClass, GlowState, Phase};
pub use totals::Totals;
