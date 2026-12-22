//! Two soft notes when a block or a break ends, for people who asked for them. They
//! are made here, so there is no sound file to ship, and played by Windows itself, so
//! no window has to be awake for it.

use std::f32::consts::TAU;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Chime {
    /// A block ended: down to rest.
    Done,
    /// A break ended: up again.
    Back,
}

const RATE: u32 = 44_100;
const SECONDS: f32 = 1.9;
/// Second note after the first.
const STEP_S: f32 = 0.2;
const LOUDNESS: f32 = 0.16;

/// E5 and B4.
const HIGH: f32 = 659.26;
const LOW: f32 = 493.88;

/// A bell-like note: a few partials that fade, the higher ones faster.
fn note(freq: f32, t: f32) -> f32 {
    if t < 0.0 {
        return 0.0;
    }
    let attack = (t / 0.008).min(1.0);
    let partials = [(1.0, 1.0, 0.55), (2.0, 0.22, 0.3), (3.01, 0.07, 0.16)];
    let sum: f32 = partials
        .iter()
        .map(|(times, level, fade_s)| level * (TAU * freq * times * t).sin() * (-t / fade_s).exp())
        .sum();
    attack * sum
}

/// A mono 16-bit WAV file.
pub fn wav(which: Chime) -> Vec<u8> {
    let (first, second) = match which {
        Chime::Done => (HIGH, LOW),
        Chime::Back => (LOW, HIGH),
    };
    let samples = (SECONDS * RATE as f32) as u32;
    let bytes = samples * 2;
    let mut out = Vec::with_capacity(44 + bytes as usize);
    out.extend_from_slice(b"RIFF");
    out.extend_from_slice(&(36 + bytes).to_le_bytes());
    out.extend_from_slice(b"WAVEfmt ");
    out.extend_from_slice(&16u32.to_le_bytes());
    out.extend_from_slice(&1u16.to_le_bytes()); // PCM
    out.extend_from_slice(&1u16.to_le_bytes()); // mono
    out.extend_from_slice(&RATE.to_le_bytes());
    out.extend_from_slice(&(RATE * 2).to_le_bytes());
    out.extend_from_slice(&2u16.to_le_bytes());
    out.extend_from_slice(&16u16.to_le_bytes());
    out.extend_from_slice(b"data");
    out.extend_from_slice(&bytes.to_le_bytes());
    for i in 0..samples {
        let t = i as f32 / RATE as f32;
        // To nothing at the very end, so it cannot click.
        let tail = ((SECONDS - t) / 0.2).min(1.0);
        let x = (note(first, t) + note(second, t - STEP_S)) * tail * LOUDNESS;
        out.extend_from_slice(&((x * f32::from(i16::MAX)) as i16).to_le_bytes());
    }
    out
}

/// Play it, without waiting for the end.
#[cfg(windows)]
pub fn play(which: Chime) {
    use std::sync::OnceLock;
    use windows::Win32::Media::Audio::{PlaySoundW, SND_ASYNC, SND_MEMORY, SND_NODEFAULT};
    use windows::core::PCWSTR;
    static DONE: OnceLock<Vec<u8>> = OnceLock::new();
    static BACK: OnceLock<Vec<u8>> = OnceLock::new();
    let cell = match which {
        Chime::Done => &DONE,
        Chime::Back => &BACK,
    };
    let sound: &'static [u8] = cell.get_or_init(|| wav(which));
    // SAFETY: with SND_MEMORY the pointer is a WAV file in memory, which stays
    // there as long as foci runs.
    let ok = unsafe {
        PlaySoundW(
            PCWSTR(sound.as_ptr().cast()),
            None,
            SND_MEMORY | SND_ASYNC | SND_NODEFAULT,
        )
    };
    if !ok.as_bool() {
        tracing::info!("the chime could not be played");
    }
}

#[cfg(not(windows))]
pub fn play(_: Chime) {}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn it_is_a_soft_wav_that_starts_and_ends_silent() {
        for which in [Chime::Done, Chime::Back] {
            let w = wav(which);
            assert_eq!((&w[..4], &w[8..12]), (&b"RIFF"[..], &b"WAVE"[..]));
            let samples: Vec<i16> = w[44..]
                .chunks_exact(2)
                .map(|b| i16::from_le_bytes([b[0], b[1]]))
                .collect();
            let peak = samples.iter().map(|s| s.unsigned_abs()).max().unwrap_or(0);
            assert!((3_000..12_000).contains(&peak), "{peak}");
            let quiet = |s: &[i16]| s.iter().all(|x| x.unsigned_abs() < 40);
            assert!(quiet(&samples[..2]) && quiet(&samples[samples.len() - 20..]));
        }
    }
}
