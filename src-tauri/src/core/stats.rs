use chrono::{DateTime, Datelike, Local, NaiveDate, TimeZone};
use serde::{Deserialize, Serialize};

const DAY_MS: i64 = 24 * 60 * 60 * 1000;

/// Local calendar day key. Historical rows keep the key they were written with
/// so a timezone change never rewrites past days.
pub fn date_key(ms: i64) -> String {
    let dt: DateTime<Local> = Local
        .timestamp_millis_opt(ms)
        .single()
        .unwrap_or_else(|| Local.timestamp_millis_opt(0).unwrap());
    format!("{:04}-{:02}-{:02}", dt.year(), dt.month(), dt.day())
}

pub fn date_key_to_ms(key: &str) -> Option<i64> {
    let date = NaiveDate::parse_from_str(key, "%Y-%m-%d").ok()?;
    let naive = date.and_hms_opt(0, 0, 0)?;
    Local
        .from_local_datetime(&naive)
        .single()
        .map(|dt| dt.timestamp_millis())
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DailyStat {
    pub date_key: String,
    pub focused_seconds: i64,
    pub sessions_completed: i64,
    pub intentions_completed: i64,
    pub points_earned: i64,
    pub target_seconds: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ContributionDay {
    pub date_key: String,
    pub focused_seconds: i64,
    /// 0 = no focus, 4 = target met or exceeded.
    pub level: u8,
    pub target_seconds: i64,
}

/// Focus intensity relative to the user's own target — never relative to other
/// people, and never a streak judgement.
pub fn intensity(focused_seconds: i64, target_seconds: i64) -> u8 {
    if focused_seconds <= 0 {
        return 0;
    }
    if target_seconds <= 0 {
        return 1;
    }
    let ratio = focused_seconds as f64 / target_seconds as f64;
    if ratio >= 1.0 {
        4
    } else if ratio >= 0.5 {
        3
    } else if ratio >= 0.2 {
        2
    } else {
        1
    }
}

/// Builds a dense calendar window ending on `today` so the graph has no holes.
pub fn contribution_window(
    stats: &[DailyStat],
    today_key: &str,
    days: usize,
    default_target_seconds: i64,
) -> Vec<ContributionDay> {
    let Some(end_ms) = date_key_to_ms(today_key) else {
        return Vec::new();
    };
    let start_ms = end_ms - (days as i64 - 1) * DAY_MS;
    let mut out = Vec::with_capacity(days);
    let mut key_ms = start_ms;
    while key_ms <= end_ms {
        let key = date_key(key_ms);
        let row = stats.iter().find(|row| row.date_key == key);
        let focused = row.map(|r| r.focused_seconds).unwrap_or(0);
        let target = row
            .map(|r| r.target_seconds)
            .filter(|t| *t > 0)
            .unwrap_or(default_target_seconds);
        out.push(ContributionDay {
            date_key: key,
            focused_seconds: focused,
            level: intensity(focused, target),
            target_seconds: target,
        });
        key_ms += DAY_MS;
    }
    out
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PeriodTotals {
    pub focused_seconds: i64,
    pub sessions_completed: i64,
    pub intentions_completed: i64,
    pub active_days: i64,
    pub days_in_period: i64,
    pub average_active_day_seconds: i64,
}

pub fn totals(stats: &[DailyStat]) -> PeriodTotals {
    let focused_seconds: i64 = stats.iter().map(|s| s.focused_seconds).sum();
    let active_days = stats.iter().filter(|s| s.focused_seconds > 0).count() as i64;
    PeriodTotals {
        focused_seconds,
        sessions_completed: stats.iter().map(|s| s.sessions_completed).sum(),
        intentions_completed: stats.iter().map(|s| s.intentions_completed).sum(),
        active_days,
        days_in_period: stats.len() as i64,
        average_active_day_seconds: if active_days > 0 {
            focused_seconds / active_days
        } else {
            0
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn intensity_reflects_personal_target() {
        assert_eq!(intensity(0, 5400), 0);
        assert_eq!(intensity(30, 5400), 1);
        assert_eq!(intensity(1200, 5400), 2);
        assert_eq!(intensity(3000, 5400), 3);
        assert_eq!(intensity(5400, 5400), 4);
        assert_eq!(intensity(9000, 5400), 4);
    }

    #[test]
    fn window_is_dense_and_ordered() {
        let today = "2026-12-05";
        let stats = vec![DailyStat {
            date_key: today.into(),
            focused_seconds: 3600,
            sessions_completed: 2,
            intentions_completed: 1,
            points_earned: 40,
            target_seconds: 7200,
        }];
        let window = contribution_window(&stats, today, 7, 5400);
        assert_eq!(window.len(), 7);
        assert_eq!(window[6].date_key, today);
        assert_eq!(window[6].focused_seconds, 3600);
        assert_eq!(window[6].level, 3);
        assert_eq!(window[0].level, 0);
    }

    #[test]
    fn totals_average_over_active_days_only() {
        let stats = vec![
            DailyStat {
                date_key: "2026-12-01".into(),
                focused_seconds: 3600,
                sessions_completed: 1,
                intentions_completed: 0,
                points_earned: 20,
                target_seconds: 5400,
            },
            DailyStat {
                date_key: "2026-12-02".into(),
                focused_seconds: 1800,
                sessions_completed: 1,
                intentions_completed: 1,
                points_earned: 10,
                target_seconds: 5400,
            },
            DailyStat {
                date_key: "2026-12-03".into(),
                focused_seconds: 0,
                sessions_completed: 0,
                intentions_completed: 0,
                points_earned: 0,
                target_seconds: 5400,
            },
        ];
        let totals = totals(&stats);
        assert_eq!(totals.focused_seconds, 5400);
        assert_eq!(totals.active_days, 2);
        assert_eq!(totals.average_active_day_seconds, 2700);
    }

    #[test]
    fn date_key_roundtrips() {
        let key = date_key(1_767_000_000_000);
        assert!(date_key_to_ms(&key).is_some());
        assert_eq!(
            date_key_to_ms(&date_key(date_key_to_ms(&key).unwrap())),
            date_key_to_ms(&key)
        );
    }
}
