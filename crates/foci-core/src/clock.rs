//! Injected time. The engine never reads the wall clock.

use std::cell::Cell;

/// Milliseconds since an arbitrary, monotonic epoch chosen by the host.
pub type Millis = u64;

/// A monotonic time source supplied by the host (real) or a test (simulated).
pub trait Clock {
    fn now(&self) -> Millis;
}

/// A clock that only moves when told to. Used by tests and scenarios.
#[derive(Debug, Default)]
pub struct SimClock {
    now: Cell<Millis>,
}

impl SimClock {
    pub fn new(start: Millis) -> Self {
        Self {
            now: Cell::new(start),
        }
    }

    pub fn advance(&self, by: Millis) {
        self.now.set(self.now.get().saturating_add(by));
    }

    pub fn set(&self, to: Millis) {
        assert!(to >= self.now.get(), "SimClock must stay monotonic");
        self.now.set(to);
    }
}

impl Clock for SimClock {
    fn now(&self) -> Millis {
        self.now.get()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sim_clock_advances_only_when_told() {
        let c = SimClock::new(1_000);
        assert_eq!(c.now(), 1_000);
        c.advance(250);
        assert_eq!(c.now(), 1_250);
        c.set(2_000);
        assert_eq!(c.now(), 2_000);
    }

    #[test]
    #[should_panic(expected = "monotonic")]
    fn sim_clock_refuses_to_go_back() {
        let c = SimClock::new(10);
        c.set(5);
    }
}
