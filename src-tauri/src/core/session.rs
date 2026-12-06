use serde::{Deserialize, Serialize};

use crate::core::{CoreError, Result};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SessionMode {
    Countdown,
    Pomodoro,
    Stopwatch,
}

impl SessionMode {
    pub fn as_str(self) -> &'static str {
        match self {
            SessionMode::Countdown => "countdown",
            SessionMode::Pomodoro => "pomodoro",
            SessionMode::Stopwatch => "stopwatch",
        }
    }

    pub fn parse(value: &str) -> Result<Self> {
        match value {
            "countdown" => Ok(SessionMode::Countdown),
            "pomodoro" => Ok(SessionMode::Pomodoro),
            "stopwatch" => Ok(SessionMode::Stopwatch),
            other => Err(CoreError::Validation(format!(
                "unknown session mode: {other}"
            ))),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SessionStatus {
    Running,
    Paused,
    Completed,
    Abandoned,
}

impl SessionStatus {
    pub fn as_str(self) -> &'static str {
        match self {
            SessionStatus::Running => "running",
            SessionStatus::Paused => "paused",
            SessionStatus::Completed => "completed",
            SessionStatus::Abandoned => "abandoned",
        }
    }

    pub fn parse(value: &str) -> Result<Self> {
        match value {
            "running" => Ok(SessionStatus::Running),
            "paused" => Ok(SessionStatus::Paused),
            "completed" => Ok(SessionStatus::Completed),
            "abandoned" => Ok(SessionStatus::Abandoned),
            other => Err(CoreError::Validation(format!(
                "unknown session status: {other}"
            ))),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Session {
    pub id: String,
    pub task_id: Option<String>,
    pub intention: Option<String>,
    pub success_criteria: Option<String>,
    pub mode: SessionMode,
    pub status: SessionStatus,
    pub started_at_ms: i64,
    pub planned_duration_s: Option<i64>,
    pub planned_end_at_ms: Option<i64>,
    /// Wall-clock instant the current pause began, if paused.
    pub paused_at_ms: Option<i64>,
    pub total_paused_ms: i64,
    pub ended_at_ms: Option<i64>,
    pub elapsed_s: Option<i64>,
    pub credited_s: Option<i64>,
    pub created_at_ms: i64,
}

impl Session {
    pub fn duration_or_default(mode: SessionMode, minutes: Option<i64>) -> Result<Option<i64>> {
        match mode {
            SessionMode::Stopwatch => Ok(None),
            _ => {
                let minutes = minutes.unwrap_or(25);
                if !(1..=600).contains(&minutes) {
                    return Err(CoreError::Validation(
                        "Durations must be between 1 and 600 minutes.".into(),
                    ));
                }
                Ok(Some(minutes * 60))
            }
        }
    }

    pub fn new(
        mode: SessionMode,
        duration_s: Option<i64>,
        intention: Option<&str>,
        task_id: Option<String>,
        now_ms: i64,
    ) -> Result<Session> {
        let intention = intention
            .map(str::trim)
            .filter(|text| !text.is_empty())
            .map(|text| text.chars().take(280).collect::<String>());
        Ok(Session {
            id: uuid::Uuid::new_v4().to_string(),
            task_id,
            intention,
            success_criteria: None,
            mode,
            status: SessionStatus::Running,
            started_at_ms: now_ms,
            planned_duration_s: duration_s,
            planned_end_at_ms: duration_s.map(|d| now_ms + d * 1000),
            paused_at_ms: None,
            total_paused_ms: 0,
            ended_at_ms: None,
            elapsed_s: None,
            credited_s: None,
            created_at_ms: now_ms,
        })
    }

    /// Elapsed focused seconds derived from persisted timestamps, never from a
    /// UI interval. While paused, time is frozen at the pause instant.
    pub fn elapsed_seconds(&self, now_ms: i64) -> i64 {
        if let Some(elapsed) = self.elapsed_s {
            return elapsed.max(0);
        }
        let reference = match (self.status, self.paused_at_ms) {
            (SessionStatus::Paused, Some(paused_at)) => paused_at,
            _ => now_ms,
        };
        let active_ms = reference - self.started_at_ms - self.total_paused_ms;
        (active_ms / 1000).max(0)
    }

    pub fn remaining_seconds(&self, now_ms: i64) -> Option<i64> {
        let planned = self.planned_duration_s?;
        Some((planned - self.elapsed_seconds(now_ms)).max(0))
    }

    pub fn progress(&self, now_ms: i64) -> f64 {
        match self.planned_duration_s {
            Some(planned) if planned > 0 => {
                (self.elapsed_seconds(now_ms) as f64 / planned as f64).clamp(0.0, 1.0)
            }
            _ => 0.0,
        }
    }

    /// Credit is capped at the declared duration unless the user extends it, so
    /// leaving a timer running cannot farm growth.
    pub fn credit_seconds(&self, now_ms: i64) -> i64 {
        let elapsed = self.elapsed_seconds(now_ms);
        match self.planned_duration_s {
            Some(planned) => elapsed.min(planned),
            None => elapsed,
        }
    }

    pub fn is_overdue(&self, now_ms: i64) -> bool {
        matches!(
            (self.status, self.planned_end_at_ms),
            (SessionStatus::Running, Some(end)) if now_ms >= end
        )
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn running() -> Session {
        Session::new(SessionMode::Countdown, Some(1500), Some("write"), None, 0).unwrap()
    }

    #[test]
    fn elapsed_uses_persisted_timestamps() {
        let session = running();
        assert_eq!(session.elapsed_seconds(90_000), 90);
        assert_eq!(session.remaining_seconds(90_000), Some(1410));
    }

    #[test]
    fn pause_freezes_elapsed_and_resume_continues() {
        let mut session = running();
        session.status = SessionStatus::Paused;
        session.paused_at_ms = Some(60_000);
        assert_eq!(session.elapsed_seconds(600_000), 60);

        session.status = SessionStatus::Running;
        session.total_paused_ms = 540_000; // paused for nine minutes
        session.paused_at_ms = None;
        assert_eq!(session.elapsed_seconds(660_000), 120);
    }

    #[test]
    fn credit_is_capped_at_declared_duration() {
        let session = running();
        assert_eq!(session.credit_seconds(10_000_000), 1500);
    }

    #[test]
    fn stopwatch_has_no_remaining_time_but_credits_elapsed() {
        let session = Session::new(SessionMode::Stopwatch, None, None, None, 0).unwrap();
        assert_eq!(session.remaining_seconds(5_000), None);
        assert_eq!(session.credit_seconds(5_000), 5);
        assert_eq!(session.progress(5_000), 0.0);
    }

    #[test]
    fn overdue_only_for_running_countdown_past_deadline() {
        let session = running();
        assert!(!session.is_overdue(1_499_000));
        assert!(session.is_overdue(1_500_000));
        let stopwatch = Session::new(SessionMode::Stopwatch, None, None, None, 0).unwrap();
        assert!(!stopwatch.is_overdue(10_000_000));
    }

    #[test]
    fn duration_validation() {
        assert_eq!(
            Session::duration_or_default(SessionMode::Pomodoro, None).unwrap(),
            Some(1500)
        );
        assert!(Session::duration_or_default(SessionMode::Countdown, Some(0)).is_err());
        assert!(Session::duration_or_default(SessionMode::Countdown, Some(601)).is_err());
        assert_eq!(
            Session::duration_or_default(SessionMode::Stopwatch, Some(30)).unwrap(),
            None
        );
    }
}
