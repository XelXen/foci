//! The app's clock: unix milliseconds that never run backwards while a session
//! runs, and that know when the PC slept. The engine runs on this time too.

use chrono::Local;
use foci_core::Millis;
use std::time::Instant;

/// The date ran ahead of us by this much: the PC slept, or somebody set the date.
const JUMP: Millis = 5_000;
/// The ticker runs every second. A gap this long means the PC slept.
const GAP: Millis = 30_000;

pub struct HostClock {
    start: Instant,
    /// Unix ms at `start`.
    offset: Millis,
    /// When somebody last looked at the clock ([`HostClock::sync`]).
    seen: Millis,
    /// Time tests have skipped, and how far the wall clock is off.
    #[cfg(test)]
    pub skipped: Millis,
    #[cfg(test)]
    pub wall_off: i64,
}

impl HostClock {
    pub fn new() -> Self {
        let offset = Local::now().timestamp_millis().max(0) as Millis;
        Self {
            start: Instant::now(),
            offset,
            seen: offset,
            #[cfg(test)]
            skipped: 0,
            #[cfg(test)]
            wall_off: 0,
        }
    }

    /// The same clock, some time later (a restart, in tests).
    #[cfg(test)]
    pub fn later(&self, ms: Millis) -> Self {
        let mut c = Self { ..*self };
        c.skipped += ms;
        c.seen = c.now();
        c
    }

    pub fn now(&self) -> Millis {
        let up = self.start.elapsed().as_millis() as Millis;
        #[cfg(test)]
        let up = up + self.skipped;
        self.offset + up
    }

    fn wall(&self) -> Millis {
        let ms = Local::now().timestamp_millis();
        #[cfg(test)]
        let ms = ms + self.skipped as i64 + self.wall_off;
        ms.max(0) as Millis
    }

    /// Catch up with the wall clock. If the PC slept, says since when.
    pub fn sync(&mut self) -> Option<Millis> {
        let ahead = self.wall().saturating_sub(self.now());
        if ahead > JUMP {
            self.offset += ahead;
        }
        let (now, since) = (self.now(), self.seen);
        self.seen = now;
        (ahead > JUMP || now > since + GAP).then_some(since)
    }

    /// Follow a wall clock that was set back. Only while nothing is being timed.
    /// Returns whether time moved.
    pub fn go_back(&mut self) -> bool {
        let behind = self.now().saturating_sub(self.wall());
        if behind <= JUMP {
            return false;
        }
        self.offset = self.offset.saturating_sub(behind);
        self.seen = self.now();
        true
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const HOUR: i64 = 3_600_000;

    #[test]
    fn a_second_is_no_gap_but_a_nap_is() {
        let mut c = HostClock::new();
        c.skipped += 1_000;
        assert_eq!(c.sync(), None);
        let before = c.now();
        c.skipped += 60_000;
        let since = c.sync().unwrap_or(0);
        assert!((before..before + 1_000).contains(&since), "{since}");
        assert_eq!(c.sync(), None);
    }

    #[test]
    fn a_wall_clock_that_ran_ahead_means_the_pc_slept() {
        let mut c = HostClock::new();
        let before = c.now();
        c.wall_off += HOUR;
        assert!(c.sync().is_some());
        assert!(c.now() >= before + HOUR as u64);
        assert_eq!(c.sync(), None);
    }

    #[test]
    fn a_wall_clock_set_back_is_followed_only_when_asked() {
        let mut c = HostClock::new();
        let before = c.now();
        c.wall_off -= HOUR;
        assert_eq!(c.sync(), None);
        assert!(c.now() >= before, "time does not run backwards by itself");
        assert!(c.go_back());
        assert!(c.now() < before);
        assert!(!c.go_back());
        c.wall_off += 2_000;
        assert!(!c.go_back(), "small steps are ignored");
    }
}
