//! foci-core: the pure domain of foci.
//!
//! Rule: nothing in this crate touches the OS, IO, the wall clock or a random
//! source. Time and randomness are injected through [`Clock`] and [`Rng`], which
//! is what makes the engine fully testable with simulated time.

pub mod classify;
pub mod clock;
pub mod config;
pub mod drift;
pub mod economy;
pub mod engine;
pub mod reef;
pub mod rng;
pub mod session;
pub mod state;
pub mod tree;

pub use clock::{Clock, Millis, SimClock};
pub use rng::{Rng, SplitMix64};
pub use state::{ActivityClass, GlowState, Phase};
pub mod activity;
pub use activity::{ActivityEvent, ActivityKind, WindowInfo};
pub use classify::{Classifier, Signature, Source, Verdict};
pub use config::{DriftConfig, FocusConfig, SessionConfig};
pub use economy::{EconomyConfig, Item, ItemKind};
pub use engine::{Engine, Observed, Totals};
pub use session::{ActiveSession, Block, BlockKind, CoreEvent, SessionSummary, Tracker};
pub use tree::{DayInput, Leaf, Segment, Stage, TreeConfig, TreeLife, TreeModel};
