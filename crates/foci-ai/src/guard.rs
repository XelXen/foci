//! Rate limiting and circuit breaking. Time is passed in, so both are pure and testable.

use std::time::{Duration, Instant};

/// Token bucket: `rpm` requests per minute with a burst of `burst`.
#[derive(Debug, Clone)]
pub struct RateLimiter {
    rpm: f64,
    burst: f64,
    tokens: f64,
    last: Option<Instant>,
}

impl RateLimiter {
    pub fn new(rpm: u32, burst: u32) -> Self {
        Self {
            rpm: f64::from(rpm.max(1)),
            burst: f64::from(burst.max(1)),
            tokens: f64::from(burst.max(1)),
            last: None,
        }
    }

    fn refill(&mut self, now: Instant) {
        if let Some(last) = self.last {
            let dt = now.saturating_duration_since(last).as_secs_f64();
            self.tokens = (self.tokens + dt * self.rpm / 60.0).min(self.burst);
        }
        self.last = Some(now);
    }

    /// Take a token if one is available.
    pub fn try_take(&mut self, now: Instant) -> bool {
        self.refill(now);
        if self.tokens >= 1.0 {
            self.tokens -= 1.0;
            true
        } else {
            false
        }
    }

    /// The server said 429: halve the rate (never below 1 rpm) and empty the bucket.
    pub fn back_off(&mut self) {
        self.rpm = (self.rpm / 2.0).max(1.0);
        self.tokens = 0.0;
    }
}

/// Opens after `threshold` consecutive failures and stays open for `cooldown`;
/// then lets one probe through (half-open).
#[derive(Debug, Clone)]
pub struct Breaker {
    threshold: u32,
    cooldown: Duration,
    failures: u32,
    open_until: Option<Instant>,
}

impl Breaker {
    pub fn new(threshold: u32, cooldown: Duration) -> Self {
        Self {
            threshold: threshold.max(1),
            cooldown,
            failures: 0,
            open_until: None,
        }
    }

    pub fn allows(&self, now: Instant) -> bool {
        self.open_until.is_none_or(|t| now >= t)
    }

    pub fn success(&mut self) {
        self.failures = 0;
        self.open_until = None;
    }

    pub fn failure(&mut self, now: Instant) {
        self.failures += 1;
        if self.failures >= self.threshold {
            self.open_until = Some(now + self.cooldown);
        }
    }

    pub fn is_open(&self, now: Instant) -> bool {
        !self.allows(now)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bucket_refills_at_rate() {
        let t0 = Instant::now();
        let mut r = RateLimiter::new(60, 2);
        assert!(r.try_take(t0));
        assert!(r.try_take(t0));
        assert!(!r.try_take(t0));
        assert!(!r.try_take(t0 + Duration::from_millis(500)));
        assert!(r.try_take(t0 + Duration::from_millis(1100)));
    }

    #[test]
    fn back_off_halves_rate() {
        let t0 = Instant::now();
        let mut r = RateLimiter::new(60, 1);
        r.back_off();
        assert!(!r.try_take(t0));
        assert!(!r.try_take(t0 + Duration::from_millis(1500)));
        assert!(r.try_take(t0 + Duration::from_millis(2100)));
    }

    #[test]
    fn breaker_opens_and_half_opens() {
        let t0 = Instant::now();
        let mut b = Breaker::new(3, Duration::from_secs(60));
        b.failure(t0);
        b.failure(t0);
        assert!(b.allows(t0));
        b.failure(t0);
        assert!(b.is_open(t0 + Duration::from_secs(59)));
        assert!(b.allows(t0 + Duration::from_secs(60)));
        b.success();
        assert!(b.allows(t0));
    }
}
