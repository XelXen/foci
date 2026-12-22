//! Raw activity events as produced by a sensor. Pure data: the sensor stamps them
//! with host time; the engine consumes them.

use crate::clock::Millis;
use serde::{Deserialize, Serialize};

/// Identity of the foreground window. `title` may be redacted by privacy settings.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
#[serde(rename_all = "camelCase")]
pub struct WindowInfo {
    /// Executable file name, lowercased (e.g. `code.exe`).
    pub app: String,
    pub title: String,
    /// Registrable domain if the app is a browser and the URL could be read.
    pub domain: Option<String>,
    /// The app is using the microphone.
    #[serde(default)]
    pub on_call: bool,
    /// A private (incognito) browser window, or one that may still turn out to be.
    #[serde(default)]
    pub private: bool,
    /// Windows has the program on its list of games, or a shop installed it as one.
    #[serde(default)]
    pub game: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
#[serde(rename_all = "camelCase", tag = "type")]
pub enum ActivityKind {
    /// A different window came to the foreground.
    Foreground { window: WindowInfo },
    /// The foreground window's title (or URL) changed.
    TitleChanged { window: WindowInfo },
    /// No input since `for_ms` ago, and nothing that explains it (a video, a call).
    IdleStart { for_ms: Millis },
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

/// Browsers, whose windows are known by the site they show.
pub fn is_browser(app: &str) -> bool {
    const BROWSERS: &[&str] = &[
        "chrome",
        "msedge",
        "firefox",
        "brave",
        "opera",
        "arc",
        "vivaldi",
        "chromium",
        "zen",
        "librewolf",
        "waterfox",
        "thorium",
        "floorp",
        "comet",
        "dia",
        "duckduckgo",
    ];
    BROWSERS.contains(&app.trim_end_matches(".exe"))
}

/// Reduce a URL host to the part users recognise (`www.youtube.com` → `youtube.com`).
/// Deliberately simple: strips scheme, path, port, credentials and a leading `www.`.
/// A page of the browser itself is "browser", a file on this PC "file".
pub fn domain_of(url: &str) -> Option<String> {
    let s = url.trim();
    // Browsers leave "file://" out until the address is clicked: "C:/notes/paper.pdf".
    let drive = matches!(s.as_bytes(), [d, b':', b'/' | b'\\', ..] if d.is_ascii_alphabetic());
    if drive || s.starts_with('/') {
        return Some("file".into());
    }
    let s = match s.split_once("://") {
        Some(("file", _)) => return Some("file".into()),
        Some((
            "chrome" | "edge" | "brave" | "about" | "opera" | "vivaldi" | "chrome-extension"
            | "moz-extension",
            _,
        )) => {
            return Some("browser".into());
        }
        Some((_, rest)) => rest,
        None => s,
    };
    let host = s.split(['/', '?', '#']).next()?;
    let host = host.rsplit('@').next()?;
    let host = host.split(':').next()?.to_ascii_lowercase();
    let host = host.strip_prefix("www.").unwrap_or(&host).to_string();
    let plausible =
        (host.contains('.') || host == "localhost") && !host.contains(' ') && host.len() <= 253;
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
        assert_eq!(domain_of("localhost:5173").as_deref(), Some("localhost"));
        assert_eq!(domain_of("chrome://settings").as_deref(), Some("browser"));
        for file in [
            "file:///C:/notes/paper.pdf",
            "C:/notes/paper.pdf",
            r"D:\notes\paper.pdf",
            "/home/ada/paper.pdf",
        ] {
            assert_eq!(domain_of(file).as_deref(), Some("file"), "{file}");
        }
        assert_eq!(domain_of("a:b"), None);
    }
}
