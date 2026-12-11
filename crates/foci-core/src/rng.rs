//! Injected randomness. Deterministic given a seed, so trees and jitter replay exactly.

pub trait Rng {
    fn next_u64(&mut self) -> u64;

    /// Uniform float in [0, 1).
    fn next_f64(&mut self) -> f64 {
        (self.next_u64() >> 11) as f64 * (1.0 / (1u64 << 53) as f64)
    }
}

/// SplitMix64: tiny, fast, well-distributed, and fully specified (stable across versions).
#[derive(Debug, Clone)]
pub struct SplitMix64 {
    state: u64,
}

impl SplitMix64 {
    pub fn new(seed: u64) -> Self {
        Self { state: seed }
    }
}

impl Rng for SplitMix64 {
    fn next_u64(&mut self) -> u64 {
        self.state = self.state.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = self.state;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        z ^ (z >> 31)
    }
}

#[cfg(test)]
mod tests {
    use super::{Rng, SplitMix64};
    use proptest::prelude::{prop_assert, prop_assert_eq, proptest};

    #[test]
    fn known_vector() {
        // Reference values for seed 0 from the SplitMix64 paper implementation.
        let mut r = SplitMix64::new(0);
        assert_eq!(r.next_u64(), 0xE220_A839_7B1D_CDAF);
        assert_eq!(r.next_u64(), 0x6E78_9E6A_A1B9_65F4);
    }

    proptest! {
        #[test]
        fn same_seed_same_stream(seed: u64) {
            let mut a = SplitMix64::new(seed);
            let mut b = SplitMix64::new(seed);
            for _ in 0..32 { prop_assert_eq!(a.next_u64(), b.next_u64()); }
        }

        #[test]
        fn floats_in_unit_interval(seed: u64) {
            let mut r = SplitMix64::new(seed);
            for _ in 0..64 {
                let f = r.next_f64();
                prop_assert!((0.0..1.0).contains(&f));
            }
        }
    }
}
