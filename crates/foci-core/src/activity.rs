//! Raw activity events as produced by a sensor. Pure data: the sensor stamps them
//! with host time; the engine consumes them.

use crate::clock::Millis;
use serde::{Deserialize, Serialize};

/// Identity of the foreground window. `title` may be redacted by privacy settings.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
#[serde(rename_all = "camelCase")]
pub struct WindowInfo {
    /// Executable file name, lowercased (e.g. `code.exe`).
    pub app: String,
    pub title: String,
    /// Registrable domain if the app is a browser and the URL could be read.
    pub domain: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
#[serde(rename_all = "camelCase", tag = "type")]
pub enum ActivityKind {
    /// A different window came to the foreground.
    Foreground { window: WindowInfo },
    /// The foreground window's title (or URL) changed.
    TitleChanged { window: WindowInfo },
    /// No input for the idle threshold.
    IdleStart,
    /// Input resumed after an idle period.
    IdleEnd,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
#[serde(rename_all = "camelCase")]
pub struct ActivityEvent {
    pub at: Millis,
    pub kind: ActivityKind,
}

/// Reduce a URL host to the part users recognise (`www.youtube.com` → `youtube.com`).
/// Deliberately simple: strips scheme, path, port, credentials and a leading `www.`.
pub fn domain_of(url: &str) -> Option<String> {
    let s = url.trim();
    let s = s.split_once("://").map_or(s, |(_, rest)| rest);
    let host = s.split(['/', '?', '#']).next()?;
    let host = host.rsplit('@').next()?;
    let host = host.split(':').next()?.to_ascii_lowercase();
    let host = host.strip_prefix("www.").unwrap_or(&host).to_string();
    let plausible = host.contains('.') && !host.contains(' ') && host.len() <= 253;
    plausible.then_some(host)
}

#[cfg(test)]
mod tests {
    use super::domain_of;

    #[test]
    fn extracts_domains() {
        assert_eq!(
            domain_of("https://www.youtube.com/watch?v=x").as_deref(),
            Some("youtube.com")
        );
        assert_eq!(
            domain_of("github.com/tauri-apps").as_deref(),
            Some("github.com")
        );
        assert_eq!(
            domain_of("http://user:pw@Docs.RS:443/x").as_deref(),
            Some("docs.rs")
        );
        assert_eq!(domain_of("search terms typed in omnibox"), None);
        assert_eq!(domain_of("localhost:5173"), None);
    }
}
