//! Gate (PLAN.md Phase 4): the economy cannot accelerate growth. Any sequence of
//! purchases and Rain leaves the tree's life and geometry untouched, except for
//! wilted leaves that Rain may revive.

use foci_core::economy::{can_buy, catalog};
use foci_core::tree::{DayInput, TreeConfig, fingerprint, generate, live};
use proptest::prelude::*;

fn days(mins: &[u16]) -> Vec<DayInput> {
    mins.iter()
        .enumerate()
        .map(|(i, &m)| DayInput {
            index: i as u32,
            weekday: (i % 7) as u8,
            focused_min: f64::from(m),
            quality: f64::from(m) * 0.8,
            target_min: 180.0,
        })
        .collect()
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(200))]

    #[test]
    fn purchases_and_rain_never_change_growth(
        mins in prop::collection::vec(0u16..400, 1..120),
        seed in any::<u64>(),
        buys in prop::collection::vec(0usize..12, 0..20),
        rain in 0u32..50,
    ) {
        let cfg = TreeConfig::default();
        let d = days(&mins);
        let today = d.len() as u32 - 1;
        let life = live(&cfg, 0.0, &d, today);

        // Spend freely: the result of buying is only an inventory list.
        let cat = catalog();
        let mut owned: Vec<String> = Vec::new();
        let mut dew = 10_000i64;
        for b in buys {
            let id = &cat[b % cat.len()].id;
            if let Ok(price) = can_buy(id, &owned, dew, false) {
                dew -= i64::from(price);
                owned.push(id.clone());
            }
        }
        // Life is computed from days alone; there is no other input to pass.
        prop_assert_eq!(&live(&cfg, 0.0, &d, today), &life);

        let plain = generate(seed, &life, &d, 0);
        let rained = generate(seed, &life, &d, rain);
        prop_assert_eq!(fingerprint(&plain), fingerprint(&rained));
        prop_assert_eq!(&plain.segments, &rained.segments);
        prop_assert_eq!(plain.leaves.len(), rained.leaves.len());
        let wilted = |m: &foci_core::TreeModel| m.leaves.iter().filter(|l| l.wilted).count();
        prop_assert!(wilted(&rained) <= wilted(&plain));
        prop_assert_eq!(wilted(&plain) - wilted(&rained), (rain as usize).min(wilted(&plain)));
    }

    #[test]
    fn more_work_never_shrinks_the_tree(mins in prop::collection::vec(0u16..400, 1..90), extra in 1u16..300, at in 0usize..90) {
        let cfg = TreeConfig::default();
        let a = days(&mins);
        let mut more = mins.clone();
        let i = at % more.len();
        more[i] = more[i].saturating_add(extra);
        let b = days(&more);
        let t = a.len() as u32 - 1;
        let (la, lb) = (live(&cfg, 0.0, &a, t), live(&cfg, 0.0, &b, t));
        prop_assert!(lb.lifetime_hours >= la.lifetime_hours);
        prop_assert!(lb.stage >= la.stage || lb.died_on.is_some() != la.died_on.is_some());
    }
}
