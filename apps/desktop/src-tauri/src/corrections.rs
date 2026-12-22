//! "It's work" and "Not work": what you say about a place holds for goals like the
//! one you said it for, until you make it hold for every goal or take it back.

use crate::model::CorrectionView;
use crate::runtime::Runtime;
use foci_core::activity::is_browser;
use foci_core::{Correction, Observed, Verdict, Why};

impl Runtime {
    pub(crate) fn load_corrections(&mut self) {
        let stored = self.store.corrections().unwrap_or_else(|e| {
            tracing::warn!("could not load corrections: {e}");
            Vec::new()
        });
        for c in stored {
            // Kept under another spelling, or for a browser as a whole.
            let place = self.classifier.places().canonical(&c.place);
            if place != c.place || is_browser(&place) {
                let _ = self.store.delete_correction(&c.place, c.goal.as_deref());
                if is_browser(&place) {
                    continue;
                }
                let _ = self
                    .store
                    .put_correction(&Correction { place, ..c.clone() }, self.unix_now());
            }
            self.classifier.learn(c);
        }
    }

    /// One tap about the window in front, while a session runs. "It's work" also
    /// hands back the drift this session has counted there.
    pub fn correct(&mut self, label: Observed) -> Option<CorrectionView> {
        let now = self.catch_up();
        let goal = self.tracker.session()?.intent.clone();
        let front = self.front.clone()?;
        let said = match front.place.key {
            Some(place) => {
                if label == Observed::OnTask {
                    let (ms, d) = self.ledger.forgive(&place);
                    self.tracker.forgive(ms, d);
                    self.ledger.reset(self.tracker.engine().totals());
                }
                let c = Correction {
                    place,
                    goal: Some(goal),
                    label,
                };
                self.keep(&c);
                Some(self.correction_view(&c))
            }
            // A page foci has no name for: only its title, only this session.
            None => {
                let v = Verdict {
                    label,
                    why: Why::YouSaid { always: false },
                    ask: false,
                };
                self.classifier.remember(front.signature, v);
                None
            }
        };
        if let Some(f) = &mut self.front {
            f.verdict = self.classifier.classify(&f.window);
        }
        self.tracker.correct(now, label);
        said
    }

    /// Say it for goals like `goal`, or (`None`) for every goal. For every goal
    /// replaces what was said the same way for single ones; the rest stay as
    /// exceptions.
    pub fn set_correction(&mut self, place: &str, goal: Option<String>, label: Observed) {
        let now = self.catch_up();
        let c = Correction {
            place: self.classifier.places().canonical(place),
            goal,
            label,
        };
        if c.goal.is_none() {
            let covered: Vec<Correction> = (self.classifier.corrections())
                .filter(|x| x.place == c.place && x.label == label && x.goal.is_some())
                .cloned()
                .collect();
            covered.iter().for_each(|x| self.drop_correction(x));
        }
        self.keep(&c);
        self.judge_front(now);
    }

    pub fn remove_correction(&mut self, place: &str, goal: Option<String>) {
        let now = self.catch_up();
        self.drop_correction(&Correction {
            place: place.to_string(),
            goal,
            label: Observed::Unknown,
        });
        self.judge_front(now);
    }

    /// Newest first.
    pub fn corrections(&self) -> Vec<CorrectionView> {
        let mut all: Vec<CorrectionView> = (self.classifier.corrections())
            .map(|c| self.correction_view(c))
            .collect();
        all.reverse();
        all
    }

    fn keep(&mut self, c: &Correction) {
        if let Err(e) = self.store.put_correction(c, self.unix_now()) {
            tracing::warn!("could not save a correction: {e}");
        }
        self.classifier.learn(c.clone());
    }

    fn drop_correction(&mut self, c: &Correction) {
        let _ = self.store.delete_correction(&c.place, c.goal.as_deref());
        self.classifier.forget(&c.place, c.goal.as_deref());
    }

    fn correction_view(&self, c: &Correction) -> CorrectionView {
        CorrectionView {
            name: self.classifier.places().name_of(&c.place),
            place: c.place.clone(),
            goal: c.goal.clone(),
            label: c.label,
        }
    }
}
