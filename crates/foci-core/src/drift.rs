//! Closed-form drift curves. Exact for any step size, so simulated and real
//! time give identical traces.

use crate::config::DriftConfig;

/// D after `x` seconds of post-grace OffTask exposure: ease-in to 0.5 at
/// `rise_mid`, then ease-out to 1.0 at `rise_full` (seconds since OffTask began).
pub fn rise_curve(c: &DriftConfig, x: f64) -> f64 {
    let a = c.rise_mid_s - c.grace_s;
    let b = c.rise_full_s - c.rise_mid_s;
    if x <= 0.0 {
        0.0
    } else if x < a {
        0.5 * (x / a).powi(2)
    } else if x < a + b {
        let u = (x - a) / b;
        0.5 + 0.5 * (1.0 - (1.0 - u).powi(2))
    } else {
        1.0
    }
}

/// Inverse of [`rise_curve`]: the exposure that would produce `d`.
pub fn rise_inverse(c: &DriftConfig, d: f64) -> f64 {
    let a = c.rise_mid_s - c.grace_s;
    let b = c.rise_full_s - c.rise_mid_s;
    let d = d.clamp(0.0, 1.0);
    if d <= 0.5 {
        a * (2.0 * d).sqrt()
    } else {
        a + b * (1.0 - (1.0 - (2.0 * d - 1.0)).sqrt())
    }
}

/// Advance D by `dt` seconds of post-grace OffTask.
pub fn rise(c: &DriftConfig, d: f64, dt: f64) -> f64 {
    rise_curve(c, rise_inverse(c, d) + dt)
}

/// Exponential recovery with the configured half-life; snaps tiny values to 0.
pub fn recover(c: &DriftConfig, d: f64, dt: f64) -> f64 {
    let next = d * 0.5f64.powf(dt / c.recovery_half_life_s);
    if next < 1e-3 { 0.0 } else { next }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hits_the_spec_points() {
        let c = DriftConfig::default();
        assert_eq!(rise_curve(&c, 0.0), 0.0);
        assert!((rise_curve(&c, 45.0) - 0.5).abs() < 1e-9); // 60 s total incl. grace
        assert!((rise_curve(&c, 135.0) - 1.0).abs() < 1e-9); // 150 s total
    }

    #[test]
    fn inverse_round_trips() {
        let c = DriftConfig::default();
        for i in 0..=100 {
            let d = f64::from(i) / 100.0;
            assert!(
                (rise_curve(&c, rise_inverse(&c, d)) - d).abs() < 1e-9,
                "d={d}"
            );
        }
    }

    #[test]
    fn stepping_equals_one_jump() {
        let c = DriftConfig::default();
        let mut d = 0.0;
        for _ in 0..90 {
            d = rise(&c, d, 1.0);
        }
        assert!((d - rise(&c, 0.0, 90.0)).abs() < 1e-9);
    }

    #[test]
    fn recovery_from_full_is_fast() {
        let c = DriftConfig::default();
        let t = c.recovery_half_life_s * (10f64).log2();
        assert!(t < 25.0);
        assert!(recover(&c, 1.0, t + 0.01) < 0.1);
    }
}
