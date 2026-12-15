//! Life in the tank and the chronicle (ADR 0009).

use super::chronicle::{Census, Story, narrate};
use super::genes::Genome;
use super::life::{Being, Fate, Outcome, Tide, live};
use crate::SplitMix64;

fn being(
    id: i64,
    species: &str,
    kind: &str,
    family: i64,
    founder: bool,
    rng: &mut SplitMix64,
) -> Being {
    Being {
        id,
        species: species.into(),
        kind: kind.into(),
        family,
        genome: Genome::founder(false, false, super::life::born_hunter(kind), rng),
        generation: 0,
        founder,
        fresh: false,
    }
}

/// Run `blocks` blocks, applying each outcome like the runtime does.
fn run(pop: &mut Vec<Being>, blocks: usize, tide: Tide, rng: &mut SplitMix64) -> Vec<Outcome> {
    let mut next = 1000;
    let mut all = Vec::new();
    for _ in 0..blocks {
        let o = live(pop, tide, rng);
        pop.retain(|b| !o.died.iter().any(|d| d.id == b.id));
        for nb in &o.born {
            pop.push(Being {
                id: next,
                species: nb.species.clone(),
                kind: nb.kind.clone(),
                family: nb.family,
                genome: nb.genome,
                generation: nb.generation,
                founder: false,
                fresh: false,
            });
            next += 1;
        }
        all.push(o);
    }
    all
}

const CLEAN: Tide = Tide {
    minutes: 25.0,
    quality: 1.0,
    darkness: 0.0,
    cap: 24,
};

#[test]
fn founders_are_never_eaten_and_the_tank_keeps_its_cap() {
    let mut rng = SplitMix64::new(7);
    let mut pop = vec![
        being(1, "tang", "fish", 1, true, &mut rng),
        being(2, "shark", "shark", 2, true, &mut rng),
        being(3, "minnow", "school", 3, true, &mut rng),
    ];
    for o in run(&mut pop, 120, CLEAN, &mut rng) {
        assert!(
            o.died.iter().all(|d| d.id > 3 || d.fate == Fate::Retired),
            "a founder died: {:?}",
            o.died
        );
    }
    assert!(pop.len() <= CLEAN.cap);
}

#[test]
fn hunters_catch_grazers_of_other_families_and_breed_from_it() {
    let mut rng = SplitMix64::new(11);
    let mut pop = vec![
        being(1, "tang", "fish", 1, true, &mut rng),
        being(2, "eel", "eel", 2, true, &mut rng),
    ];
    let outs = run(&mut pop, 60, CLEAN, &mut rng);
    let eaten = outs
        .iter()
        .flat_map(|o| &o.fates)
        .filter(|d| matches!(d.fate, Fate::Eaten { by: 2 }))
        .count();
    let hunter_young = outs
        .iter()
        .flat_map(|o| &o.born)
        .filter(|b| b.family == 2)
        .count();
    assert!(eaten > 5, "eaten {eaten}");
    assert!(hunter_young > 0, "hunters bred from their catch");
}

#[test]
fn murky_focus_feeds_fewer_young() {
    let births = |q: f64, seed: u64| {
        let mut rng = SplitMix64::new(seed);
        let mut pop = vec![being(1, "tang", "fish", 1, true, &mut rng)];
        run(
            &mut pop,
            30,
            Tide {
                quality: q,
                cap: 400,
                ..CLEAN
            },
            &mut rng,
        )
        .iter()
        .map(|o| o.born.len())
        .sum::<usize>()
    };
    assert!(births(0.0, 5) < births(1.0, 5));
}

#[test]
fn no_focus_no_life() {
    let mut rng = SplitMix64::new(1);
    let pop = vec![being(1, "tang", "fish", 1, true, &mut rng)];
    assert_eq!(
        live(
            &pop,
            Tide {
                minutes: 0.0,
                ..CLEAN
            },
            &mut rng
        ),
        Outcome::default()
    );
}

#[test]
fn a_grazing_family_can_grow_teeth() {
    let mut rng = SplitMix64::new(2024);
    let mut pop = vec![
        being(1, "tang", "fish", 1, true, &mut rng),
        being(2, "minnow", "school", 2, true, &mut rng),
    ];
    let outs = run(&mut pop, 600, CLEAN, &mut rng);
    let teeth = outs
        .iter()
        .flat_map(|o| &o.born)
        .find(|b| b.new_traits.contains(&"teeth"));
    let b = teeth.expect("a mutant with teeth within 600 blocks");
    assert!(b.genome.hunts());
}

#[test]
fn the_dark_selects_for_glow() {
    let mut rng = SplitMix64::new(42);
    let mut pop: Vec<Being> = (0..6)
        .map(|i| being(i + 1, "jelly", "jelly", i + 1, i < 2, &mut rng))
        .collect();
    let mean = |p: &[Being]| {
        let young: Vec<&Being> = p.iter().filter(|b| !b.founder).collect();
        young.iter().map(|b| b.genome.glow).sum::<f32>() / young.len().max(1) as f32
    };
    let start = mean(&pop);
    run(
        &mut pop,
        300,
        Tide {
            darkness: 1.0,
            cap: 16,
            ..CLEAN
        },
        &mut rng,
    );
    assert!(
        mean(&pop) > start + 0.2,
        "glow {start:.2} → {:.2}",
        mean(&pop)
    );
}

#[test]
fn the_chronicle_tells_what_happened() {
    let mut rng = SplitMix64::new(9);
    let pop = vec![
        being(1, "tang", "fish", 1, true, &mut rng),
        being(2, "eel", "eel", 2, true, &mut rng),
    ];
    let mut o = live(&pop, CLEAN, &mut rng);
    o.fates = vec![
        super::life::Death {
            id: 10,
            family: 1,
            fate: Fate::Eaten { by: 2 },
        },
        super::life::Death {
            id: 11,
            family: 1,
            fate: Fate::Eaten { by: 2 },
        },
    ];
    let before: Census = [(1, 6), (2, 1)].into();
    let after: Census = [(1, 1), (2, 2)].into();
    let name = |f: i64| {
        if f == 1 {
            "Pip".to_string()
        } else {
            "Rex".to_string()
        }
    };
    let sp = |s: &str| {
        if s == "tang" {
            "Sunny Tang".to_string()
        } else {
            s.to_string()
        }
    };
    let story = Story {
        before: &before,
        after: &after,
        outcome: &o,
        family: &name,
        species: &sp,
        named: &[],
        firsts: &[],
        max_generation_before: 0,
        quality: 1.0,
    };
    let text: Vec<String> = narrate(&story).into_iter().map(|e| e.text).collect();
    assert!(
        text.contains(&"Rex's hunters caught 2 of Pip's family.".to_string()),
        "{text:?}"
    );
    assert!(
        text.contains(&"Pip's line is down to Pip alone.".to_string()),
        "{text:?}"
    );
    let quiet = Outcome::default();
    let same: Census = [(1, 1)].into();
    let story = Story {
        before: &same,
        after: &same,
        outcome: &quiet,
        family: &name,
        species: &sp,
        named: &[],
        firsts: &[],
        max_generation_before: 0,
        quality: 0.2,
    };
    let kinds: Vec<&str> = narrate(&story).iter().map(|e| e.kind).collect();
    assert_eq!(kinds, ["murk"]);
}
