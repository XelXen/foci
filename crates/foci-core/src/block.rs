//! The parts of a session: blocks, what is saved of it, what it came to.

use crate::clock::Millis;
use crate::dive::Recorder;
use crate::totals::Totals;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
#[serde(rename_all = "camelCase")]
pub enum BlockKind {
    Work,
    Break,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Block {
    pub kind: BlockKind,
    pub started_at: Millis,
    pub planned_ms: Millis,
    /// Time away from the screen, which a work block waits out.
    pub paused_ms: Millis,
    /// Flow-aware extensions already granted to this block.
    pub extensions: u32,
}

impl Block {
    pub(crate) fn new(kind: BlockKind, started_at: Millis, minutes: u32) -> Self {
        Self {
            kind,
            started_at,
            planned_ms: min_to_ms(minutes),
            paused_ms: 0,
            extensions: 0,
        }
    }

    pub fn ends_at(&self) -> Millis {
        self.started_at + self.planned_ms + self.paused_ms
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ActiveSession {
    pub intent: String,
    pub started_at: Millis,
    /// Length of the work blocks, as chosen at the start.
    pub work_minutes: u32,
    pub block: Block,
    /// Completed work blocks in this session (notches on the pill).
    pub blocks_done: u32,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionSummary {
    pub intent: String,
    pub started_at: Millis,
    pub ended_at: Millis,
    pub totals: Totals,
    pub blocks_done: u32,
    /// How it went, one character per half minute (see `dive`).
    pub trace: String,
}

/// A running session as saved to disk, so a crash or a restart does not lose it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    pub at: Millis,
    pub session: ActiveSession,
    pub d: f64,
    pub totals: Totals,
    /// Of `totals`, what came before the current block.
    pub before_block: Totals,
    pub trace: Recorder,
}

/// Discrete things that happened during a tick; the shell turns them into UI.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
#[serde(rename_all = "camelCase", tag = "type")]
pub enum CoreEvent {
    /// Work block reached its planned end; a break is offered (never forced).
    BlockEnded {
        blocks_done: u32,
    },
    /// The user was in flow: the block silently grew.
    FlowExtended {
        extensions: u32,
    },
    /// The break was not taken: the next block runs since the last one ended.
    BlockRolled,
    /// You walked away from a finished block: the break runs since then.
    BreakTaken,
    BreakEnded,
}

pub(crate) fn min_to_ms(m: u32) -> Millis {
    u64::from(m) * 60_000
}
