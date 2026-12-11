//! Writes real generator output for UI previews (mock bridge, showcase):
//! `cargo run -p foci-core --example tree_fixtures -- ui/src/plant/fixtures`

use foci_core::tree::{DayInput, TreeConfig, generate, live};

fn history(kind: &str, n: u32) -> Vec<DayInput> {
    (0..n)
        .map(|i| {
            let weekday = (i % 7) as u8;
            let min = match kind {
                "sprout" => 40.0,
                "sapling" => 60.0,
                "diligent" => 180.0,
                "weekend" => {
                    if weekday >= 5 {
                        240.0
                    } else {
                        70.0
                    }
                }
                "recovering" => {
                    if i < 30 {
                        75.0
                    } else {
                        160.0
                    }
                }
                "collapsing" => {
                    if i < 40 {
                        150.0
                    } else {
                        10.0
                    }
                }
                _ => 0.0,
            };
            DayInput {
                index: i,
                weekday,
                focused_min: min,
                quality: min * 0.85,
                target_min: 180.0,
            }
        })
        .collect()
}

fn main() {
    let dir = std::env::args()
        .nth(1)
        .unwrap_or_else(|| "ui/src/plant/fixtures".into());
    let cfg = TreeConfig::default();
    for (kind, days) in [
        ("seed", 1),
        ("sprout", 3),
        ("sapling", 14),
        ("diligent", 90),
        ("weekend", 90),
        ("recovering", 25),
        ("collapsing", 90),
    ] {
        let d = history(kind, days);
        let life = live(&cfg, 0.0, &d, days - 1);
        let m = generate(2026, &life, &d, 0);
        let json = serde_json::json!({
            "stage": life.stage,
            "lifetimeHours": (life.lifetime_hours * 10.0).round() / 10.0,
            "vitality": (life.vitality * 100.0).round() / 100.0,
            "wilting": life.wilting,
            "segments": m.segments.iter().map(|s| [s.x0, s.y0, s.x1, s.y1, s.width, f32::from(s.depth)].map(|v| (v * 1e4).round() / 1e4)).collect::<Vec<_>>(),
            "leaves": m.leaves.iter().map(|l| [l.x, l.y, l.r, if l.wilted { 1.0 } else { 0.0 }].map(|v| (v * 1e4).round() / 1e4)).collect::<Vec<_>>(),
        });
        let path = format!("{dir}/{kind}.json");
        std::fs::write(&path, serde_json::to_string(&json).unwrap_or_default())
            .unwrap_or_else(|e| panic!("{path}: {e}"));
        println!(
            "{kind:<11} {:?} {:>6.1} h vit {:.2} wilting {} segs {} leaves {}",
            life.stage,
            life.lifetime_hours,
            life.vitality,
            life.wilting,
            m.segments.len(),
            m.leaves.len()
        );
    }
}
