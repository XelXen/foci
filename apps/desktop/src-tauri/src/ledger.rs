//! Where the session's time went, by app and site. Kept in memory while a session
//! runs and filed per day when it ends. Private places are never named.

use foci_core::{Places, Totals};
use foci_store::PlaceRow;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

#[derive(Debug, Clone, Copy, Default, PartialEq, Serialize, Deserialize)]
pub struct Spent {
    pub on_ms: u64,
    pub off_ms: u64,
    /// ∫ D dt while there, in D·seconds.
    pub d_seconds: f64,
}

/// By place key; "" is everything foci could not name.
pub type Spending = BTreeMap<String, Spent>;

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Ledger {
    pub places: Spending,
    /// The engine's totals up to which time has been filed.
    #[serde(skip)]
    seen: Totals,
}

impl Ledger {
    pub fn starting(seen: Totals) -> Self {
        Self {
            places: Spending::new(),
            seen,
        }
    }

    /// File what the totals gained since the last call under `place`.
    pub fn note(&mut self, place: &str, totals: Totals) {
        let t = totals.since(&self.seen);
        self.seen = totals;
        if t.at_screen_ms() > 0 {
            let p = self.places.entry(place.to_string()).or_default();
            p.on_ms += t.focused_ms;
            p.off_ms += t.drift_ms;
            p.d_seconds += t.d_seconds;
        }
    }

    /// The totals changed for another reason than time passing.
    pub fn reset(&mut self, totals: Totals) {
        self.seen = totals;
    }

    /// Nobody was there when `t` was counted at `place`.
    pub fn take_back(&mut self, place: &str, t: Totals) {
        if let Some(p) = self.places.get_mut(place) {
            p.on_ms = p.on_ms.saturating_sub(t.focused_ms);
            p.off_ms = p.off_ms.saturating_sub(t.drift_ms);
            p.d_seconds = (p.d_seconds - t.d_seconds).max(0.0);
        }
    }

    /// Time at `place` was work after all. Returns the drift to hand back.
    pub fn forgive(&mut self, place: &str) -> (u64, f64) {
        self.places.get_mut(place).map_or((0, 0.0), |p| {
            let back = (p.off_ms, p.d_seconds);
            p.on_ms += p.off_ms;
            p.off_ms = 0;
            p.d_seconds = 0.0;
            back
        })
    }

    /// What was added since `earlier`, for the store. A correction can hand back
    /// time from before `earlier`; that part stays as it was filed.
    pub fn since(&self, earlier: &Spending, places: &Places) -> Vec<PlaceRow> {
        let mut out: BTreeMap<&str, PlaceRow> = BTreeMap::new();
        for (key, s) in &self.places {
            let was = earlier.get(key).copied().unwrap_or_default();
            let on = s.on_ms.saturating_sub(was.on_ms) as i64;
            let off = s.off_ms.saturating_sub(was.off_ms) as i64;
            if on + off == 0 {
                continue;
            }
            let shown = public_key(places, key);
            let row = out.entry(shown).or_insert_with(|| PlaceRow {
                place: shown.to_string(),
                ..PlaceRow::default()
            });
            row.on_ms += on;
            row.off_ms += off;
        }
        out.into_values().collect()
    }

    /// Without the names of private places, for the disk.
    pub fn redacted(&self, places: &Places) -> Self {
        let mut out = Self::starting(self.seen);
        for (key, s) in &self.places {
            let p = out
                .places
                .entry(public_key(places, key).into())
                .or_default();
            p.on_ms += s.on_ms;
            p.off_ms += s.off_ms;
            p.d_seconds += s.d_seconds;
        }
        out
    }
}

fn public_key<'a>(places: &Places, key: &'a str) -> &'a str {
    let private = places.kind_of_key(key).is_some_and(|k| k.private);
    if private { "" } else { key }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn places() -> Places {
        toml::from_str(include_str!("../../../../config/places.toml"))
            .unwrap_or_else(|e| panic!("{e}"))
    }

    fn at(focused_ms: u64, drift_ms: u64) -> Totals {
        Totals {
            focused_ms,
            drift_ms,
            d_seconds: drift_ms as f64 / 1000.0,
            ..Totals::default()
        }
    }

    #[test]
    fn time_goes_to_the_place_that_was_in_front() {
        let mut l = Ledger::starting(at(5, 5));
        l.note("code", at(105, 5));
        l.note("youtube.com", at(115, 65));
        l.note("code", at(125, 65));
        assert_eq!((l.places["code"].on_ms, l.places["code"].off_ms), (110, 0));
        assert_eq!(l.places["youtube.com"].off_ms, 60);
        let (ms, d) = l.forgive("youtube.com");
        assert_eq!((ms, l.places["youtube.com"].on_ms), (60, 70));
        assert!(d > 0.0);
        assert_eq!(l.forgive("youtube.com"), (0, 0.0), "only once");
    }

    #[test]
    fn private_places_are_filed_without_a_name() {
        let p = places();
        let mut l = Ledger::default();
        l.note("code", at(10, 0));
        let before = l.places.clone();
        l.note("tinder.com", at(10, 30));
        l.note("", at(10, 40));
        l.note("code", at(20, 40));
        let rows = l.since(&before, &p);
        let got: Vec<_> = rows
            .iter()
            .map(|r| (r.place.as_str(), r.on_ms, r.off_ms))
            .collect();
        assert_eq!(got, [("", 0, 40), ("code", 10, 0)]);
        assert!(!l.redacted(&p).places.contains_key("tinder.com"));
    }
}
