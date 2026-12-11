//! foci-core: the pure domain of foci.
//!
//! Rule: nothing in this crate touches the OS, IO, the wall clock or a random
//! source. Time and randomness are injected through [`Clock`] and [`Rng`], which
//! is what makes the engine fully testable with simulated time.

pub mod clock;
pub mod rng;
pub mod state;

pub use clock::{Clock, Millis, SimClock};
pub use rng::{Rng, SplitMix64};
pub use state::{ActivityClass, GlowState, Phase};
pub mod activity;
pub use activity::{ActivityEvent, ActivityKind, WindowInfo};
