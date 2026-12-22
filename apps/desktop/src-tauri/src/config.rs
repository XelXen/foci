//! The files in `config/`, built into the app. A broken one falls back to its
//! defaults, so that foci still starts.

use foci_core::{FocusConfig, Goals, Places};
use serde::de::DeserializeOwned;

fn parse<T: DeserializeOwned + Default>(name: &str, text: &str) -> T {
    toml::from_str(text).unwrap_or_else(|e| {
        tracing::error!("config/{name} is invalid, going without it: {e}");
        T::default()
    })
}

pub fn focus() -> FocusConfig {
    let text = include_str!("../../../../config/focus.toml");
    let cfg: FocusConfig = parse("focus.toml", text);
    match cfg.validate() {
        Ok(()) => cfg,
        Err(e) => {
            tracing::error!("config/focus.toml: {e}; using the defaults");
            FocusConfig::default()
        }
    }
}

pub fn places() -> Places {
    parse(
        "places.toml",
        include_str!("../../../../config/places.toml"),
    )
}

pub fn goals() -> Goals {
    parse("goals.toml", include_str!("../../../../config/goals.toml"))
}
