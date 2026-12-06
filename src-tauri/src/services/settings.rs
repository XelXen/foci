use rusqlite::{params, Connection};
use serde::Serialize;

use crate::core::{CoreError, Result};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    pub edge_enabled: bool,
    pub edge_activation_px: i64,
    pub edge_position: String,
    pub daily_target_minutes: i64,
    pub reduced_motion: String,
    pub observation_enabled: bool,
    /// Comma-separated process names the user marked off-task for this device.
    /// Matched locally against the foreground process (and title when enabled).
    pub excluded_apps: String,
    /// Off by default: reading window titles is a separate, narrower permission.
    pub foreground_titles: bool,
    pub notifications_enabled: bool,
    pub sleep_behavior: String,
}

impl Default for Settings {
    fn default() -> Self {
        Settings {
            edge_enabled: true,
            edge_activation_px: 14,
            edge_position: "right".into(),
            daily_target_minutes: 90,
            reduced_motion: "system".into(),
            observation_enabled: false,
            excluded_apps: String::new(),
            foreground_titles: false,
            notifications_enabled: true,
            sleep_behavior: "wall_clock".into(),
        }
    }
}

impl Settings {
    /// Declared exclusions as a clean list. Entries are process names or
    /// title fragments, matched case-insensitively.
    pub fn excluded_app_list(&self) -> Vec<String> {
        self.excluded_apps
            .split(',')
            .map(str::trim)
            .filter(|entry| !entry.is_empty())
            .map(str::to_string)
            .collect()
    }
}

fn raw(conn: &Connection, key: &str) -> Option<String> {
    conn.query_row("SELECT value FROM settings WHERE key = ?1", [key], |row| {
        row.get::<_, String>(0)
    })
    .ok()
}

pub fn load(conn: &Connection) -> Settings {
    let defaults = Settings::default();
    Settings {
        edge_enabled: raw(conn, "edge_enabled")
            .map(|v| v == "true")
            .unwrap_or(defaults.edge_enabled),
        edge_activation_px: raw(conn, "edge_activation_px")
            .and_then(|v| v.parse().ok())
            .unwrap_or(defaults.edge_activation_px),
        edge_position: raw(conn, "edge_position").unwrap_or(defaults.edge_position),
        daily_target_minutes: raw(conn, "daily_target_minutes")
            .and_then(|v| v.parse().ok())
            .unwrap_or(defaults.daily_target_minutes),
        reduced_motion: raw(conn, "reduced_motion").unwrap_or(defaults.reduced_motion),
        observation_enabled: raw(conn, "observation_enabled")
            .map(|v| v == "true")
            .unwrap_or(defaults.observation_enabled),
        excluded_apps: raw(conn, "excluded_apps").unwrap_or(defaults.excluded_apps),
        foreground_titles: raw(conn, "foreground_titles")
            .map(|v| v == "true")
            .unwrap_or(defaults.foreground_titles),
        notifications_enabled: raw(conn, "notifications_enabled")
            .map(|v| v == "true")
            .unwrap_or(defaults.notifications_enabled),
        sleep_behavior: raw(conn, "sleep_behavior").unwrap_or(defaults.sleep_behavior),
    }
}

pub fn daily_target_seconds(conn: &Connection) -> Result<i64> {
    Ok(load(conn).daily_target_minutes * 60)
}

fn validate(key: &str, value: &str) -> Result<()> {
    let bool_value = value == "true" || value == "false";
    match key {
        "edge_enabled" | "observation_enabled" | "notifications_enabled" | "foreground_titles"
            if bool_value =>
        {
            Ok(())
        }
        "excluded_apps" => {
            if value.chars().count() > 400 {
                return Err(CoreError::Validation(
                    "Keep the off-task app list under 400 characters.".into(),
                ));
            }
            let entries: Vec<&str> = value
                .split(',')
                .map(str::trim)
                .filter(|entry| !entry.is_empty())
                .collect();
            if entries.len() > 20 {
                return Err(CoreError::Validation(
                    "List at most 20 off-task apps.".into(),
                ));
            }
            for entry in entries {
                let allowed = entry
                    .chars()
                    .all(|c| c.is_alphanumeric() || matches!(c, ' ' | '.' | '-' | '_'));
                if entry.chars().count() > 60 || !allowed {
                    return Err(CoreError::Validation(format!(
                        "\"{entry}\" is not a valid app name. Use letters, numbers, spaces, dots, or hyphens."
                    )));
                }
            }
            Ok(())
        }
        "edge_activation_px" => {
            let px: i64 = value
                .parse()
                .map_err(|_| CoreError::Validation("Activation width must be a number.".into()))?;
            if (4..=80).contains(&px) {
                Ok(())
            } else {
                Err(CoreError::Validation(
                    "Activation width must be between 4 and 80 px.".into(),
                ))
            }
        }
        "daily_target_minutes" => {
            let minutes: i64 = value
                .parse()
                .map_err(|_| CoreError::Validation("Daily target must be a number.".into()))?;
            if (15..=720).contains(&minutes) {
                Ok(())
            } else {
                Err(CoreError::Validation(
                    "Daily target must be between 15 and 720 minutes.".into(),
                ))
            }
        }
        "edge_position" if value == "left" || value == "right" => Ok(()),
        "reduced_motion" if ["system", "reduced", "full"].contains(&value) => Ok(()),
        "sleep_behavior" if ["wall_clock", "pause_on_sleep", "ask"].contains(&value) => Ok(()),
        "edge_enabled" | "observation_enabled" | "notifications_enabled" | "foreground_titles" => {
            Err(CoreError::Validation(format!(
                "{key} must be true or false."
            )))
        }
        "edge_position" => Err(CoreError::Validation(
            "Edge position must be left or right.".into(),
        )),
        "reduced_motion" => Err(CoreError::Validation(
            "Motion must be system, reduced, or full.".into(),
        )),
        "sleep_behavior" => Err(CoreError::Validation(
            "Sleep behavior must be wall_clock, pause_on_sleep, or ask.".into(),
        )),
        other => Err(CoreError::Validation(format!("Unknown setting: {other}"))),
    }
}

pub fn set(conn: &Connection, key: &str, value: &str) -> Result<Settings> {
    validate(key, value)?;
    conn.execute(
        "INSERT INTO settings (key, value) VALUES (?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![key, value],
    )?;
    Ok(load(conn))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::persistence::open_in_memory;

    #[test]
    fn defaults_load_without_rows() {
        let conn = open_in_memory().unwrap();
        let settings = load(&conn);
        assert!(settings.edge_enabled);
        assert_eq!(settings.daily_target_minutes, 90);
        assert!(!settings.observation_enabled);
    }

    #[test]
    fn settings_round_trip_and_validate() {
        let conn = open_in_memory().unwrap();
        set(&conn, "daily_target_minutes", "120").unwrap();
        assert_eq!(load(&conn).daily_target_minutes, 120);
        assert_eq!(daily_target_seconds(&conn).unwrap(), 7200);

        assert!(set(&conn, "daily_target_minutes", "5").is_err());
        assert!(set(&conn, "edge_position", "diagonal").is_err());
        assert!(set(&conn, "not_a_setting", "1").is_err());
        assert!(set(&conn, "edge_enabled", "yes").is_err());
    }

    #[test]
    fn excluded_apps_are_parsed_and_validated() {
        let conn = open_in_memory().unwrap();
        set(&conn, "excluded_apps", " steam.exe ,  discord.exe ").unwrap();
        assert_eq!(
            load(&conn).excluded_app_list(),
            vec!["steam.exe".to_string(), "discord.exe".to_string()]
        );
        assert!(set(&conn, "excluded_apps", "steam;rm -rf").is_err());
        assert!(set(&conn, "excluded_apps", &"a,".repeat(25)).is_err());
    }
}
