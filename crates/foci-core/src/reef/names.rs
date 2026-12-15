//! Names for founders and for mutants worth remembering (ADR 0009).

use crate::Rng;

pub const FOUNDERS: &[&str] = &[
    "Pip", "Ivy", "Moss", "Juno", "Bix", "Wren", "Kip", "Nell", "Tam", "Odo", "Lark", "Fen", "Rue",
    "Sol", "Bo", "Mika", "Pell", "Quill", "Ash", "Fig", "Hob", "Ike", "Jas", "Kai", "Lumi", "Mo",
    "Nox", "Ollo", "Pim", "Remy", "Saba", "Tuk", "Uma", "Vee", "Wim", "Yara", "Zed", "Bram",
    "Cleo", "Dax", "Esme", "Fitz", "Gus", "Hale", "Isla", "Jory", "Kit", "Loa", "Mabel", "Nim",
    "Otto", "Pia", "Rook", "Suki", "Tove", "Ulla", "Vesper", "Wally", "Xan", "Yuki", "Zola",
    "Bean", "Cora", "Echo", "Fable", "Gem", "Hush", "Iris", "Juniper", "Koa", "Lolo", "Marlo",
    "Nori",
];

/// Names that suit a trait a mutant was born with.
pub fn for_trait(t: &str) -> &'static [&'static str] {
    match t {
        "teeth" => &[
            "Chomp", "Fang", "Snap", "Gnash", "Rex", "Maw", "Nip", "Crunch",
        ],
        "luminous" => &["Lumen", "Glim", "Wisp", "Halo", "Ember", "Flare", "Beacon"],
        "giant" => &["Titan", "Atlas", "Bulk", "Goliath", "Mammoth", "Boulder"],
        "tiny" => &["Speck", "Mote", "Pico", "Crumb", "Dot", "Pebble"],
        "swift" => &["Dart", "Zip", "Flick", "Bolt", "Streak", "Zoom"],
        "albino" => &["Ghost", "Pearl", "Frost", "Snow", "Chalk"],
        "recolored" => &["Prism", "Opal", "Tint", "Hue", "Dye", "Glimmer"],
        _ => FOUNDERS,
    }
}

/// A name from `pool` nobody in `taken` has; repeats get a numeral.
pub fn pick(pool: &[&str], taken: &[String], rng: &mut dyn Rng) -> String {
    let pool = if pool.is_empty() { FOUNDERS } else { pool };
    let start = (rng.next_f64() * pool.len() as f64) as usize;
    for k in 0..pool.len() {
        let n = pool.get((start + k) % pool.len()).copied().unwrap_or("Pip");
        if !taken.iter().any(|t| t == n) {
            return n.to_string();
        }
    }
    let base = pool.get(start % pool.len()).copied().unwrap_or("Pip");
    (2..)
        .map(|i| format!("{base} {}", roman(i)))
        .find(|n| !taken.contains(n))
        .unwrap_or_else(|| base.to_string())
}

fn roman(mut n: u32) -> String {
    let mut s = String::new();
    for (v, r) in [(10, "X"), (9, "IX"), (5, "V"), (4, "IV"), (1, "I")] {
        while n >= v {
            s.push_str(r);
            n -= v;
        }
    }
    s
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::SplitMix64;

    #[test]
    fn names_are_unique_then_numbered() {
        let mut rng = SplitMix64::new(3);
        let mut taken: Vec<String> = Vec::new();
        for _ in 0..12 {
            let n = pick(&["Rex", "Fang"], &taken, &mut rng);
            assert!(!taken.contains(&n), "{n} repeated");
            taken.push(n);
        }
        assert!(taken.iter().any(|n| n.ends_with(" II")));
    }
}
