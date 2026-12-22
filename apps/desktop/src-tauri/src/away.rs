//! Leaving and coming back. While nobody is there a work block waits. Back after a
//! while, you can say that it was work. Gone for an hour, the session ended when
//! you left.

use crate::runtime::{Outcome, Runtime};
use crate::sessions::Finished;
use foci_core::{BlockKind, Millis, Observed};

/// Shorter than this is not worth asking about.
const ASK_FROM: Millis = 5 * 60_000;
/// Pressing "Start" and what it starts can be this far apart.
const A_MOMENT: Millis = 5_000;

impl Runtime {
    /// Tell the engine what is in front, unless nobody is there to see it.
    pub(crate) fn observe_front(&mut self, now: Millis) {
        let label = match &self.front {
            _ if self.idle => Observed::Away,
            Some(f) => f.verdict.label,
            None => Observed::Unknown,
        };
        let gone_since = self.tracker.gone_since();
        self.tracker.observe(now, label);
        if label == Observed::Away {
            return;
        }
        if let Some(at) = self.left_at.take() {
            self.news.push(Outcome::EndedMeanwhile { at });
        }
        if let Some(since) = gone_since {
            self.came_back(now, since);
        }
    }

    /// Somebody is back who was gone since `since`.
    fn came_back(&mut self, now: Millis, since: Millis) {
        let Some(block) = self.tracker.session().map(|s| &s.block) else {
            return;
        };
        let news = match block.kind {
            // The break began because they left, so they may not know.
            BlockKind::Break if block.started_at == since && now < block.ends_at() => {
                Outcome::BackOnBreak {
                    left_ms: block.ends_at() - now,
                }
            }
            BlockKind::Break => return,
            // They left on a break, which is over by now.
            BlockKind::Work if since + A_MOMENT < block.started_at => Outcome::BackLate,
            BlockKind::Work => {
                let away_ms = (now - since).min(self.tracker.block_totals().away_ms);
                self.was_away = (away_ms >= ASK_FROM).then_some(away_ms);
                if self.was_away.is_none() {
                    return;
                }
                Outcome::CameBack { away_ms }
            }
        };
        self.news.push(news);
    }

    /// Somebody pressed a button, so they are there, and know what is going on.
    pub(crate) fn here(&mut self) -> Millis {
        let now = self.catch_up();
        self.idle = false;
        if self.tracker.is_away() {
            self.observe_front(now);
        }
        self.news.clear();
        self.was_away = None;
        now
    }

    /// "You were away 24 min. Was that work?"
    pub fn answer_away(&mut self, was_work: bool) {
        let now = self.catch_up();
        let Some(ms) = self.was_away.take() else {
            return;
        };
        if was_work && self.phase() == foci_core::Phase::Focus {
            self.tracker.claim(now, ms);
            self.ledger.reset(self.tracker.engine().totals());
            self.save_running(now, true);
        }
    }

    /// Nobody has been here for an hour.
    pub(crate) fn is_gone(&self, now: Millis) -> bool {
        let gone_after = Millis::from(self.focus.session.away_ends_minutes) * 60_000;
        let left = self.tracker.gone_since();
        self.tracker.session().is_some() && left.is_some_and(|at| now >= at + gone_after)
    }

    /// Nobody came back, so the session ended when they left.
    pub(crate) fn end_if_gone(&mut self, now: Millis) -> Option<Finished> {
        if !self.is_gone(now) {
            return None;
        }
        let left = self.tracker.gone_since()?;
        let at = left.max(self.tracker.session()?.started_at);
        let ended = self.end_at(at);
        self.left_at = Some(at);
        ended
    }
}
