//! Is somebody there? Typing and mouse moves say so. Without them a video that is
//! playing, or a call, says it too, for a while. Pure: the sensor feeds it samples.

use foci_core::{ActivityKind, Millis};

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct PresenceConfig {
    /// No sign of anybody for this long: they left.
    pub gone_ms: Millis,
    /// A video explains missing input for this long, a call for that long. Longer
    /// than this, it plays to an empty chair.
    pub video_ms: Millis,
    pub call_ms: Millis,
}

impl Default for PresenceConfig {
    fn default() -> Self {
        Self {
            gone_ms: 4 * 60_000,
            video_ms: 45 * 60_000,
            call_ms: 90 * 60_000,
        }
    }
}

/// One look at the PC.
#[derive(Debug, Clone, Copy, Default, PartialEq)]
pub struct Sample {
    pub since_input_ms: Millis,
    /// Something keeps the screen on and makes a sound.
    pub video: bool,
    /// An app people call each other with uses the microphone.
    pub call: bool,
}

#[derive(Debug, Clone, Default)]
pub struct Presence {
    cfg: PresenceConfig,
    /// Last sign of somebody.
    sign: Millis,
    idle: bool,
}

impl Presence {
    pub fn new(cfg: PresenceConfig, now: Millis) -> Self {
        Self {
            cfg,
            sign: now,
            idle: false,
        }
    }

    /// What changed, if anything did.
    pub fn sample(&mut self, now: Millis, s: Sample) -> Option<ActivityKind> {
        let input = now.saturating_sub(s.since_input_ms);
        if self.idle {
            // Only input brings somebody back: the next video starts by itself.
            let back = input > self.sign && s.since_input_ms < self.cfg.gone_ms;
            if back {
                self.idle = false;
                self.sign = input;
            }
            return back.then_some(ActivityKind::IdleEnd);
        }
        let explained = s.video && s.since_input_ms < self.cfg.video_ms
            || s.call && s.since_input_ms < self.cfg.call_ms;
        self.sign = if explained { now } else { self.sign.max(input) };
        let for_ms = now.saturating_sub(self.sign);
        self.idle = for_ms >= self.cfg.gone_ms;
        self.idle.then_some(ActivityKind::IdleStart { for_ms })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const MIN: Millis = 60_000;

    /// Samples every 5 s from minute `from` to `to` without any input since minute 0.
    fn run(p: &mut Presence, from: Millis, to: Millis, s: Sample) -> Vec<(Millis, ActivityKind)> {
        (from * MIN / 5_000 + 1..=to * MIN / 5_000)
            .map(|i| i * 5_000)
            .filter_map(|now| {
                let s = Sample {
                    since_input_ms: now,
                    ..s
                };
                p.sample(now, s).map(|k| (now, k))
            })
            .collect()
    }

    #[test]
    fn no_input_for_four_minutes_means_gone_and_a_key_brings_you_back() {
        let mut p = Presence::new(PresenceConfig::default(), 0);
        let got = run(&mut p, 0, 10, Sample::default());
        assert_eq!(
            got,
            [(4 * MIN, ActivityKind::IdleStart { for_ms: 4 * MIN })]
        );
        let key = Sample {
            since_input_ms: 2_000,
            ..Sample::default()
        };
        assert_eq!(p.sample(10 * MIN + 5_000, key), Some(ActivityKind::IdleEnd));
        assert_eq!(p.sample(10 * MIN + 10_000, key), None);
    }

    #[test]
    fn a_video_explains_it_until_it_ends() {
        let mut p = Presence::new(PresenceConfig::default(), 0);
        let video = Sample {
            video: true,
            ..Sample::default()
        };
        assert_eq!(run(&mut p, 0, 30, video), []);
        // It ends at minute 30; only the time after it was nobody's.
        let got = run(&mut p, 30, 40, Sample::default());
        assert_eq!(
            got,
            [(34 * MIN, ActivityKind::IdleStart { for_ms: 4 * MIN })]
        );
        // The next one starting by itself is no sign of anybody.
        assert_eq!(run(&mut p, 40, 60, video), []);
    }

    #[test]
    fn nobody_watches_or_listens_forever() {
        let at = |s: Sample| {
            let mut p = Presence::new(PresenceConfig::default(), 0);
            run(&mut p, 0, 200, s).first().map(|(now, _)| now / MIN)
        };
        let (video, call) = (true, true);
        let none = Sample::default();
        assert_eq!(at(Sample { video, ..none }), Some(48));
        assert_eq!(at(Sample { call, ..none }), Some(93));
    }
}
