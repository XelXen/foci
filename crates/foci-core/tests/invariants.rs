//! Property tests for the engine invariants (PLAN.md §1.3).

use foci_core::{DriftConfig, Engine, Observed};
use proptest::prelude::*;

fn obs() -> impl Strategy<Value = Observed> {
    prop_oneof![
        Just(Observed::OnTask),
        Just(Observed::Neutral),
        Just(Observed::OffTask),
        Just(Observed::Away),
        Just(Observed::Break),
        Just(Observed::Unknown),
    ]
}

/// (gap in whole seconds before the observation, observation)
fn timeline() -> impl Strategy<Value = Vec<(u64, Observed)>> {
    prop::collection::vec((0u64..120, obs()), 1..60)
}

fn play(steps: &[(u64, Observed)], tick_ms: u64) -> Engine {
    let mut e = Engine::new(DriftConfig::default(), 0);
    let mut t = 0;
    for (gap, o) in steps {
        let target = t + gap * 1000;
        while t + tick_ms < target {
            t += tick_ms;
            e.advance(t);
        }
        t = target;
        e.observe(t, *o);
    }
    e.advance(t + 30_000);
    e
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(400))]

    #[test]
    fn d_stays_in_unit_interval(steps in timeline()) {
        let mut e = Engine::new(DriftConfig::default(), 0);
        let mut t = 0;
        for (gap, o) in steps {
            t += gap * 1000;
            e.observe(t, o);
            prop_assert!((0.0..=1.0).contains(&e.d()));
        }
    }

    #[test]
    fn result_does_not_depend_on_tick_rate(steps in timeline()) {
        let a = play(&steps, 1_000);
        let b = play(&steps, 250);
        prop_assert!((a.d() - b.d()).abs() < 1e-9, "1s={} 250ms={}", a.d(), b.d());
        prop_assert_eq!(a.class(), b.class());
    }

    #[test]
    fn engine_is_deterministic(steps in timeline()) {
        let a = play(&steps, 1_000);
        let b = play(&steps, 1_000);
        prop_assert_eq!(a.d().to_bits(), b.d().to_bits());
    }

    #[test]
    fn neutral_never_changes_d(steps in timeline(), hold in 1u64..3_600_000) {
        let mut e = play(&steps, 1_000);
        let t = e.now();
        e.observe(t, Observed::Neutral);
        let d = e.d();
        e.advance(t + hold);
        prop_assert_eq!(e.d(), d);
    }

    #[test]
    fn short_blips_cost_nothing(on_s in 1u64..600, blip_s in 1u64..=10) {
        let mut e = Engine::new(DriftConfig::default(), 0);
        e.observe(0, Observed::OnTask);
        e.observe(on_s * 1000, Observed::OffTask);
        e.observe((on_s + blip_s) * 1000, Observed::OnTask);
        e.advance((on_s + blip_s + 5) * 1000);
        prop_assert_eq!(e.d(), 0.0);
    }

    #[test]
    fn recovery_is_under_25s_and_much_faster_than_the_fall(offtask_s in 150u64..1_000) {
        let mut e = Engine::new(DriftConfig::default(), 0);
        e.observe(0, Observed::OffTask);
        e.advance(offtask_s * 1000);
        prop_assert!((e.d() - 1.0).abs() < 1e-9);
        let t = e.now();
        e.observe(t, Observed::OnTask);
        let mut secs = 0;
        while e.d() >= 0.1 {
            secs += 1;
            e.advance(t + secs * 1000);
        }
        prop_assert!(secs < 25, "took {secs}s");
        // Falling to 1.0 takes 150 s; recovering takes ~20 s.
        prop_assert!(secs * 7 <= 150, "recovery {secs}s");
    }
}
