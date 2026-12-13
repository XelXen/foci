use super::genes::{self, Genome, Member};
use super::quests::{self, DayFacts, LifeFacts};
use super::*;
use crate::SplitMix64;

pub(crate) fn cfg() -> ReefConfig {
    toml::from_str(include_str!("../../../../config/reef.toml")).expect("config/reef.toml parses")
}

fn egg(minutes: f64, quality: f64, hours: f64, since_rare: u32) -> EggInput {
    EggInput {
        minutes,
        quality,
        lifetime_hours: hours,
        since_rare,
        golden: false,
    }
}

#[test]
fn the_catalog_is_sound() {
    let c = cfg();
    assert_eq!(c.zones.len(), 7);
    assert!(
        c.zones
            .windows(2)
            .all(|w| w[0].hours < w[1].hours && w[0].depth < w[1].depth)
    );
    for z in &c.zones {
        let n = c.species.iter().filter(|s| s.zone == z.id).count();
        assert!(n >= 5, "{} has {n} species", z.id);
    }
    let mut ids: Vec<&str> = c.species.iter().map(|s| s.id.as_str()).collect();
    ids.sort_unstable();
    ids.dedup();
    assert_eq!(ids.len(), c.species.len(), "species ids are unique");
    assert!(c.species.iter().all(
        |s| s.colors.len() == 2 && s.colors.iter().all(|h| h.len() == 7 && h.starts_with('#'))
    ));
}

#[test]
fn depth_follows_hours() {
    let c = cfg();
    assert_eq!(c.zone_index(0.0), 0);
    assert_eq!(c.zone_index(4.99), 0);
    assert_eq!(c.zone_index(5.0), 1);
    assert_eq!(c.zone_index(5000.0), 6);
    assert!((c.depth_m(2.5) - 20.0).abs() < 1e-9);
    let mut last = -1.0;
    for h in 0..1200 {
        let d = c.depth_m(f64::from(h));
        assert!(d >= last);
        last = d;
    }
}

#[test]
fn first_hatches_come_from_the_shallows() {
    let c = cfg();
    let mut rng = SplitMix64::new(7);
    for _ in 0..200 {
        let h = hatch(&c, &egg(25.0, 0.5, 0.0, 0), &mut rng).expect("a hatch");
        assert_eq!(
            c.species(&h.species).map(|s| s.zone.as_str()),
            Some("shallows")
        );
    }
}

#[test]
fn pity_guarantees_a_rare() {
    let c = cfg();
    let mut rng = SplitMix64::new(3);
    let mut since = 0;
    for _ in 0..500 {
        let h = hatch(&c, &egg(25.0, 0.0, 30.0, since), &mut rng).expect("a hatch");
        assert!(since < c.pity, "went {since} hatches without a rare");
        since = h.since_rare;
    }
}

#[test]
fn clean_long_blocks_lift_the_odds() {
    let c = cfg();
    let rare_rate = |minutes: f64, quality: f64| {
        let mut rng = SplitMix64::new(11);
        let n = 4000;
        let hits = (0..n)
            .filter(|_| {
                hatch(&c, &egg(minutes, quality, 200.0, 0), &mut rng)
                    .is_some_and(|h| h.rarity >= Rarity::Rare)
            })
            .count();
        hits as f64 / f64::from(n)
    };
    let sloppy = rare_rate(25.0, 0.1);
    let clean = rare_rate(90.0, 1.0);
    assert!(
        clean > sloppy * 2.5,
        "clean {clean:.3} vs sloppy {sloppy:.3}"
    );
}

#[test]
fn golden_eggs_are_rare_or_better() {
    let c = cfg();
    let mut rng = SplitMix64::new(5);
    for _ in 0..300 {
        let e = EggInput {
            golden: true,
            ..egg(25.0, 0.0, 0.0, 0)
        };
        assert!(hatch(&c, &e, &mut rng).is_some_and(|h| h.rarity >= Rarity::Rare));
    }
}

#[test]
fn levels_climb_and_never_skip() {
    assert_eq!(level_of(0), (1, 0, xp_to_next(1)));
    assert_eq!(level_of(xp_to_next(1)).0, 2);
    let mut last = 1;
    for xp in (0..100_000).step_by(37) {
        let (l, into, need) = level_of(xp);
        assert!(l == last || l == last + 1);
        assert!(into < need);
        last = l;
    }
    assert!(xp_for(&cfg(), 50.0, 1.0) > xp_for(&cfg(), 50.0, 0.0));
}

#[test]
fn quests_are_stable_distinct_and_measured() {
    let f = DayFacts {
        focused_min: 64.0,
        blocks: 2,
        tasks_done: 1,
        ..DayFacts::default()
    };
    let a = quests::daily("2026-12-12", 1, &f);
    let b = quests::daily("2026-12-12", 1, &f);
    assert_eq!(a, b);
    assert_eq!(a.len(), 3);
    let mut ids: Vec<&str> = a.iter().map(|q| q.id.as_str()).collect();
    ids.dedup();
    assert_eq!(ids.len(), 3);
    assert!(a.iter().all(|q| q.progress <= q.target));
    let days: std::collections::HashSet<String> = (1..=28)
        .map(|d| {
            quests::daily(&format!("2026-02-{d:02}"), 1, &f)
                .iter()
                .map(|q| q.id.clone())
                .collect::<Vec<_>>()
                .join(",")
        })
        .collect();
    assert!(days.len() > 10, "quests vary from day to day");
}

#[test]
fn achievements_track_progress() {
    let a = quests::achievements(&LifeFacts {
        hours: 12.0,
        hatches: 3,
        ..LifeFacts::default()
    });
    let get = |id: &str| {
        a.iter()
            .find(|x| x.id == id)
            .map(|x| (x.progress, x.target))
    };
    assert_eq!(get("first-hatch"), Some((1, 1)));
    assert_eq!(get("hours-10"), Some((10, 10)));
    assert_eq!(get("hours-100"), Some((12, 100)));
}

fn tank(n: usize, rng: &mut SplitMix64) -> Vec<Member> {
    (0..n)
        .map(|i| Member {
            id: i as i64,
            species: if i % 2 == 0 { "a".into() } else { "b".into() },
            genome: Genome::founder(false, false, rng),
            generation: 0,
            founder: i < 2,
        })
        .collect()
}

#[test]
fn the_dark_selects_for_glow() {
    let mut rng = SplitMix64::new(42);
    let mut pop = tank(12, &mut rng);
    let start: f32 = pop.iter().map(|m| m.genome.glow).sum::<f32>() / pop.len() as f32;
    let mut next_id = 100;
    for _ in 0..300 {
        let g = genes::evolve(&pop, 60.0, 1.0, 16, &mut rng);
        pop.retain(|m| !g.departures.contains(&m.id));
        for b in g.births {
            pop.push(Member {
                id: next_id,
                species: b.species,
                genome: b.genome,
                generation: b.generation,
                founder: false,
            });
            next_id += 1;
        }
        assert!(
            pop.iter().filter(|m| m.founder).count() == 2,
            "founders never leave"
        );
        assert!(pop.len() <= 16 + 3);
    }
    let end: f32 = pop
        .iter()
        .filter(|m| !m.founder)
        .map(|m| m.genome.glow)
        .sum::<f32>()
        / pop.iter().filter(|m| !m.founder).count().max(1) as f32;
    assert!(end > start + 0.2, "glow {start:.2} → {end:.2}");
}

#[test]
fn no_food_no_births() {
    let mut rng = SplitMix64::new(1);
    let pop = tank(4, &mut rng);
    assert_eq!(
        genes::evolve(&pop, 10.0, 0.5, 30, &mut rng),
        genes::Generation::default()
    );
}
