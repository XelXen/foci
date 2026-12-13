//! Evolution in the tank. Every creature carries a genome; focus feeds the tank,
//! fed creatures breed, offspring inherit mixed and mutated genes, and the depth
//! you have reached decides which traits thrive. Deterministic given the Rng.

use crate::Rng;
use serde::{Deserialize, Serialize};

/// Genes in [0, 1]. The renderer reads them directly.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
#[serde(rename_all = "camelCase", default)]
pub struct Genome {
    pub size: f32,
    pub speed: f32,
    /// Hue shift away from the species colours (0.5 = none).
    pub hue: f32,
    pub saturation: f32,
    /// 0..0.25 plain, ..0.5 stripes, ..0.75 spots, ..1 bands.
    pub pattern: f32,
    pub fins: f32,
    pub tail: f32,
    pub eyes: f32,
    pub glow: f32,
    /// Likes to swim with its own kind.
    pub schooling: f32,
}

impl Default for Genome {
    fn default() -> Self {
        Self {
            size: 0.5,
            speed: 0.5,
            hue: 0.5,
            saturation: 0.7,
            pattern: 0.1,
            fins: 0.5,
            tail: 0.5,
            eyes: 0.5,
            glow: 0.1,
            schooling: 0.5,
        }
    }
}

const N: usize = 10;

impl Genome {
    fn get(&self) -> [f32; N] {
        [
            self.size,
            self.speed,
            self.hue,
            self.saturation,
            self.pattern,
            self.fins,
            self.tail,
            self.eyes,
            self.glow,
            self.schooling,
        ]
    }
    fn from(a: [f32; N]) -> Self {
        let c = |v: f32| {
            if v.is_finite() {
                v.clamp(0.0, 1.0)
            } else {
                0.5
            }
        };
        Self {
            size: c(a[0]),
            speed: c(a[1]),
            hue: c(a[2]),
            saturation: c(a[3]),
            pattern: c(a[4]),
            fins: c(a[5]),
            tail: c(a[6]),
            eyes: c(a[7]),
            glow: c(a[8]),
            schooling: c(a[9]),
        }
    }

    /// A founder: the species' base look with a little individuality.
    pub fn founder(glowing: bool, schooling: bool, rng: &mut dyn Rng) -> Self {
        let mut g = Self::default();
        if glowing {
            g.glow = 0.75;
            g.eyes = 0.65;
        }
        if schooling {
            g.schooling = 0.9;
        }
        let mut a = g.get();
        for v in &mut a {
            *v += gauss(rng) * 0.05;
        }
        Self::from(a)
    }

    /// Uniform crossover plus mutation. Rarely a gene jumps (a macro-mutation).
    pub fn child(a: &Genome, b: &Genome, rng: &mut dyn Rng) -> Self {
        let (x, y) = (a.get(), b.get());
        let mut out = [0.0f32; N];
        for i in 0..N {
            let mut v = if rng.next_f64() < 0.5 { x[i] } else { y[i] };
            if rng.next_f64() < 0.35 {
                v += gauss(rng) * 0.07;
            }
            if rng.next_f64() < 0.015 {
                v = rng.next_f64() as f32;
            }
            out[i] = v;
        }
        Self::from(out)
    }

    /// Notable traits, for the field guide and the creature card.
    pub fn traits(&self) -> Vec<&'static str> {
        let mut t = Vec::new();
        if self.saturation < 0.12 {
            t.push("albino");
        }
        if self.size > 0.9 {
            t.push("giant");
        }
        if self.size < 0.1 {
            t.push("tiny");
        }
        if self.glow > 0.92 {
            t.push("luminous");
        }
        if self.speed > 0.92 {
            t.push("swift");
        }
        if (self.hue - 0.5).abs() > 0.4 {
            t.push("recolored");
        }
        t
    }
}

/// Box–Muller, one value.
fn gauss(rng: &mut dyn Rng) -> f32 {
    let u = rng.next_f64().max(1e-12);
    let v = rng.next_f64();
    ((-2.0 * u.ln()).sqrt() * (std::f64::consts::TAU * v).cos()) as f32
}

/// How well a genome suits the water at `darkness` (0 sunlit … 1 trench).
pub fn fitness(g: &Genome, darkness: f64) -> f64 {
    let d = darkness.clamp(0.0, 1.0) as f32;
    let light = 1.0 - d;
    // Light water rewards colour and speed; dark water rewards glow and big eyes; size is a trade-off.
    let score = light * (0.6 * g.saturation + 0.4 * g.speed)
        + d * (0.6 * g.glow + 0.4 * g.eyes)
        + 0.3 * (1.0 - (g.size - 0.55).abs() * 2.0);
    f64::from(score.max(0.01))
}

/// One creature as evolution sees it.
#[derive(Debug, Clone, PartialEq)]
pub struct Member {
    pub id: i64,
    pub species: String,
    pub genome: Genome,
    pub generation: u32,
    /// Hatched from focus: never leaves the tank.
    pub founder: bool,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Birth {
    pub species: String,
    pub genome: Genome,
    pub generation: u32,
    pub parents: (i64, i64),
}

#[derive(Debug, Clone, PartialEq, Default)]
pub struct Generation {
    pub births: Vec<Birth>,
    /// Members (not founders) that swim off to the open ocean.
    pub departures: Vec<i64>,
}

/// Minutes of focus that feed one birth.
pub const MINUTES_PER_BIRTH: f64 = 20.0;

/// Run evolution for a stretch of focus. Births come from food; parents are drawn
/// by fitness from the same species; when the tank is over `cap`, the least fit
/// non-founders leave. Founders are never removed.
pub fn evolve(
    pop: &[Member],
    food_minutes: f64,
    darkness: f64,
    cap: usize,
    rng: &mut dyn Rng,
) -> Generation {
    let mut out = Generation::default();
    let births = (food_minutes.max(0.0) / MINUTES_PER_BIRTH).floor().min(6.0) as usize;
    if pop.is_empty() || births == 0 {
        return out;
    }
    let fit: Vec<f64> = pop.iter().map(|m| fitness(&m.genome, darkness)).collect();
    for _ in 0..births {
        let Some(a) = draw(&fit, rng) else { break };
        let Some(pa) = pop.get(a) else { break };
        // A mate of the same species if there is one; otherwise the line continues alone.
        let mates: Vec<usize> = (0..pop.len())
            .filter(|&i| i != a && pop.get(i).is_some_and(|m| m.species == pa.species))
            .collect();
        let mw: Vec<f64> = mates
            .iter()
            .map(|&i| fit.get(i).copied().unwrap_or(0.0))
            .collect();
        let pb = draw(&mw, rng)
            .and_then(|j| mates.get(j))
            .and_then(|&i| pop.get(i))
            .unwrap_or(pa);
        out.births.push(Birth {
            species: pa.species.clone(),
            genome: Genome::child(&pa.genome, &pb.genome, rng),
            generation: pa.generation.max(pb.generation) + 1,
            parents: (pa.id, pb.id),
        });
    }
    let total = pop.len() + out.births.len();
    if total > cap {
        let mut movable: Vec<(f64, i64)> = pop
            .iter()
            .zip(&fit)
            .filter(|(m, _)| !m.founder)
            .map(|(m, f)| (*f, m.id))
            .collect();
        movable.sort_by(|x, y| x.0.total_cmp(&y.0));
        out.departures = movable
            .into_iter()
            .take(total - cap)
            .map(|(_, id)| id)
            .collect();
    }
    out
}

fn draw(weights: &[f64], rng: &mut dyn Rng) -> Option<usize> {
    let total: f64 = weights.iter().sum();
    if weights.is_empty() || total <= 0.0 {
        return None;
    }
    let mut x = rng.next_f64() * total;
    for (i, w) in weights.iter().enumerate() {
        if x < *w {
            return Some(i);
        }
        x -= w;
    }
    Some(weights.len() - 1)
}
