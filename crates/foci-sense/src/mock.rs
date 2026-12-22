//! A scripted sensor for tests and the dev scenario player.

use crate::{Sensed, Sensor, Timing};
use foci_core::ActivityEvent;
use std::sync::mpsc::{self, Receiver};

#[derive(Debug, Clone, Default)]
pub struct MockSensor {
    script: Vec<ActivityEvent>,
}

impl MockSensor {
    pub fn new(script: Vec<ActivityEvent>) -> Self {
        Self { script }
    }
}

impl Sensor for MockSensor {
    fn subscribe(&self) -> Receiver<Sensed> {
        let (tx, rx) = mpsc::channel();
        for event in self.script.iter().cloned() {
            // The receiver is alive until we return; a send can't fail here.
            let _ = tx.send(Sensed {
                event,
                timing: Timing::default(),
            });
        }
        rx
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use foci_core::ActivityKind;

    #[test]
    fn replays_script_in_order() {
        let s = MockSensor::new(vec![
            ActivityEvent {
                at: 0,
                kind: ActivityKind::IdleStart { for_ms: 0 },
            },
            ActivityEvent {
                at: 5,
                kind: ActivityKind::IdleEnd,
            },
        ]);
        let got: Vec<_> = s.subscribe().iter().map(|x| x.event.at).collect();
        assert_eq!(got, vec![0, 5]);
    }
}
