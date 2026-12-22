//! The living Deep through the runtime and a real (in-memory) store.

use crate::runtime::Runtime;
use foci_core::FocusConfig;
use foci_store::Store;

#[test]
fn blocks_tell_a_story_and_families_keep_count() {
    let mut r = Runtime::new(Store::in_memory().expect("store"), FocusConfig::default());
    let first = r.hatch(1, 25.0, 0.05).expect("a hatch");
    assert_eq!(first.story.first().map(|e| e.kind.as_str()), Some("hatch"));
    assert!(first.creature.name.is_some(), "founders are named");
    for _ in 0..60 {
        let h = r.hatch(1, 25.0, 0.05).expect("a hatch");
        assert!(!h.story.is_empty());
    }
    let v = r.deep_view();
    assert!(
        v.tank.len() <= 36,
        "the tank keeps its cap: {}",
        v.tank.len()
    );
    assert!(!v.families.is_empty());
    let alive: u32 = v.families.iter().map(|f| f.alive).sum();
    assert_eq!(
        alive as usize,
        v.tank.len(),
        "every creature belongs to a family"
    );
    assert!(
        v.families
            .iter()
            .all(|f| !f.census.is_empty() && f.census.len() <= 12)
    );
    assert!(v.chronicle.len() >= 30);
    assert_eq!(v.tide.len(), 12);
    assert_eq!(
        v.tide.last().copied(),
        Some(alive),
        "the tide ends at the tank's size"
    );
    for f in &v.families {
        assert!(f.census.iter().zip(&v.tide).all(|(n, t)| n <= t));
    }
    assert!(
        v.tank
            .iter()
            .all(|c| v.families.iter().any(|f| f.id == c.family))
    );
    // A saved hatch from before stories still reads.
    let old = serde_json::json!({ "creature": serde_json::to_value(&first.creature).expect("json"), "isNew": true, "pearls": 4, "xp": 25,
        "levelUp": null, "golden": false, "births": 1, "departures": 0, "newZone": null });
    assert!(serde_json::from_value::<crate::model_deep::HatchView>(old).is_ok());
}

#[test]
fn an_old_tank_gets_families_once() {
    let r = Runtime::new(Store::in_memory().expect("store"), FocusConfig::default());
    let row = foci_store::CreatureRow {
        id: 0,
        species: "ember-clown".into(),
        rarity: "common".into(),
        genome: "{}".into(),
        generation: 0,
        parents: None,
        founder: true,
        born_at: 1,
        day: "2026-12-01".into(),
        quality: 1.0,
        minutes: 25.0,
        departed_at: None,
        family: None,
        name: None,
        fate: None,
    };
    let f = r.store.add_creature(&row).expect("founder");
    // Rows written before migration 5 have no family.
    r.store
        .conn()
        .execute("UPDATE creatures SET family = NULL", [])
        .expect("clear");
    let k = r
        .store
        .add_creature(&foci_store::CreatureRow {
            founder: false,
            generation: 1,
            parents: Some((f, f)),
            ..row.clone()
        })
        .expect("kid");
    r.store
        .conn()
        .execute("UPDATE creatures SET family = NULL", [])
        .expect("clear");
    let v = r.deep_view();
    let fam = v.families.first().expect("a family");
    assert_eq!((fam.id, fam.alive), (f as f64, 2));
    assert!(
        v.tank
            .iter()
            .any(|c| c.id == k as f64 && c.family == f as f64)
    );
    assert!(
        v.tank.iter().any(|c| c.id == f as f64 && c.name.is_some()),
        "the founder got a name"
    );
}
