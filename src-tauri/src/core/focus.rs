use serde::{Deserialize, Serialize};

/// Deterministic focus state machine. This module never observes the user
/// directly; it classifies only the signals handed to it, and it always states
/// how strong the evidence is.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum FocusState {
    Idle,
    SessionStarting,
    OnTrack,
    PossibleDrift,
    SustainedPossibleDrift,
    IntentionalBreak,
    Paused,
    Completed,
    Disabled,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Confidence {
    Unknown,
    Low,
    Medium,
    High,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Signals {
    pub observation_enabled: bool,
    pub session_active: bool,
    pub paused: bool,
    pub on_break: bool,
    pub completed: bool,
    pub idle_seconds: i64,
    pub minutes_elapsed: i64,
    /// Only present when the user opted into foreground-app metadata.
    pub foreground_app: Option<String>,
    pub relevant_apps: Vec<String>,
    pub excluded_apps: Vec<String>,
    /// Consecutive minutes in a user-declared excluded app.
    pub excluded_app_minutes: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Classification {
    pub state: FocusState,
    pub confidence: Confidence,
    /// Short, non-judgemental description of the evidence. Accessible label too.
    pub reason: String,
    /// Gentle correction affordance; only offered when a state is uncertain.
    pub offers_correction: bool,
}

fn matches(app: &str, list: &[String]) -> bool {
    let app = app.trim().to_ascii_lowercase();
    list.iter().any(|entry| {
        let entry = entry.trim().to_ascii_lowercase();
        !entry.is_empty() && (app == entry || app.contains(&entry))
    })
}

pub fn classify(signals: &Signals) -> Classification {
    if !signals.observation_enabled {
        let state = if signals.session_active {
            FocusState::OnTrack
        } else if signals.completed {
            FocusState::Completed
        } else {
            FocusState::Idle
        };
        return Classification {
            state,
            confidence: Confidence::Unknown,
            reason: "Observation is off; showing your own session state only.".into(),
            offers_correction: false,
        };
    }

    if signals.completed {
        return Classification {
            state: FocusState::Completed,
            confidence: Confidence::High,
            reason: "Session finished.".into(),
            offers_correction: false,
        };
    }
    if signals.paused {
        return Classification {
            state: FocusState::Paused,
            confidence: Confidence::High,
            reason: "Paused by you. No drift classification while paused.".into(),
            offers_correction: false,
        };
    }
    if signals.on_break {
        return Classification {
            state: FocusState::IntentionalBreak,
            confidence: Confidence::High,
            reason: "Intentional break.".into(),
            offers_correction: false,
        };
    }
    if !signals.session_active {
        return Classification {
            state: FocusState::Idle,
            confidence: Confidence::Unknown,
            reason: "No session running.".into(),
            offers_correction: false,
        };
    }
    if signals.minutes_elapsed < 1 {
        return Classification {
            state: FocusState::SessionStarting,
            confidence: Confidence::Unknown,
            reason: "Session just started.".into(),
            offers_correction: false,
        };
    }

    let Some(app) = signals.foreground_app.as_deref() else {
        return Classification {
            state: FocusState::OnTrack,
            confidence: Confidence::Unknown,
            reason: "No app metadata available, so no drift estimate is made.".into(),
            offers_correction: false,
        };
    };

    // A correction wins over an exclusion: the user's own call is final.
    if matches(app, &signals.relevant_apps) {
        return Classification {
            state: FocusState::OnTrack,
            confidence: Confidence::High,
            reason: format!("{app} counts as part of this session because you said so."),
            offers_correction: false,
        };
    }

    // A user-declared exclusion plus sustained use is the only path to amber/red.
    if matches(app, &signals.excluded_apps) && signals.excluded_app_minutes >= 4 {
        let sustained = signals.excluded_app_minutes >= 12;
        return Classification {
            state: if sustained {
                FocusState::SustainedPossibleDrift
            } else {
                FocusState::PossibleDrift
            },
            confidence: if sustained {
                Confidence::High
            } else {
                Confidence::Medium
            },
            reason: format!(
                "{} was open for {} min, which you marked as outside this session.",
                app, signals.excluded_app_minutes
            ),
            offers_correction: true,
        };
    }

    if !signals.relevant_apps.is_empty() && !matches(app, &signals.relevant_apps) {
        // Different app, but no user rule makes that drift. Stay calm.
        return Classification {
            state: FocusState::OnTrack,
            confidence: Confidence::Low,
            reason: format!("{app} is not in this session's app list, but nothing you excluded."),
            offers_correction: true,
        };
    }

    // Idle input is ambiguous: reading, thinking, and debugging all look idle.
    Classification {
        state: FocusState::OnTrack,
        confidence: if signals.idle_seconds >= 600 {
            Confidence::Low
        } else {
            Confidence::Medium
        },
        reason: "Session running. Inactivity is not treated as distraction.".into(),
        offers_correction: false,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn active() -> Signals {
        Signals {
            observation_enabled: true,
            session_active: true,
            minutes_elapsed: 20,
            idle_seconds: 30,
            foreground_app: Some("Code.exe".into()),
            relevant_apps: vec!["code".into()],
            ..Default::default()
        }
    }

    #[test]
    fn idle_alone_is_never_drift() {
        let mut signals = active();
        signals.idle_seconds = 3600;
        // No declared-relevant app: this case is only about idle evidence.
        signals.relevant_apps.clear();
        let result = classify(&signals);
        assert_eq!(result.state, FocusState::OnTrack);
        assert_eq!(result.confidence, Confidence::Low);
    }

    #[test]
    fn excluded_app_reaches_amber_then_red() {
        let mut signals = active();
        signals.excluded_apps = vec!["youtube".into()];
        signals.foreground_app = Some("YouTube - Chrome".into());

        signals.excluded_app_minutes = 5;
        assert_eq!(classify(&signals).state, FocusState::PossibleDrift);
        assert_eq!(classify(&signals).confidence, Confidence::Medium);

        signals.excluded_app_minutes = 14;
        assert_eq!(classify(&signals).state, FocusState::SustainedPossibleDrift);
        assert_eq!(classify(&signals).confidence, Confidence::High);
        assert!(classify(&signals).offers_correction);
    }

    #[test]
    fn unrelated_app_without_rule_stays_calm() {
        let mut signals = active();
        signals.foreground_app = Some("Notion.exe".into());
        let result = classify(&signals);
        assert_eq!(result.state, FocusState::OnTrack);
        assert_eq!(result.confidence, Confidence::Low);
    }

    #[test]
    fn pause_and_break_suppress_classification() {
        let mut signals = active();
        signals.excluded_apps = vec!["youtube".into()];
        signals.foreground_app = Some("YouTube".into());
        signals.excluded_app_minutes = 60;

        signals.paused = true;
        assert_eq!(classify(&signals).state, FocusState::Paused);

        signals.paused = false;
        signals.on_break = true;
        assert_eq!(classify(&signals).state, FocusState::IntentionalBreak);
    }

    #[test]
    fn observation_off_never_reports_drift() {
        let mut signals = active();
        signals.observation_enabled = false;
        signals.excluded_app_minutes = 60;
        let result = classify(&signals);
        assert_eq!(result.confidence, Confidence::Unknown);
        assert_eq!(result.state, FocusState::OnTrack);
    }

    #[test]
    fn user_correction_overrides_an_exclusion() {
        let mut signals = active();
        signals.excluded_apps = vec!["youtube".into()];
        signals.foreground_app = Some("YouTube - Chrome".into());
        signals.excluded_app_minutes = 30;
        assert_eq!(classify(&signals).state, FocusState::SustainedPossibleDrift);

        signals.relevant_apps.push("youtube".into());
        let result = classify(&signals);
        assert_eq!(result.state, FocusState::OnTrack);
        assert_eq!(result.confidence, Confidence::High);
        assert!(!result.offers_correction);
    }

    #[test]
    fn no_metadata_means_no_estimate() {
        let mut signals = active();
        signals.foreground_app = None;
        let result = classify(&signals);
        assert_eq!(result.confidence, Confidence::Unknown);
        assert_eq!(result.state, FocusState::OnTrack);
    }
}
