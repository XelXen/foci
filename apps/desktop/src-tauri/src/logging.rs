//! Logs go to stderr (dev) and `<data dir>/logs/foci.log` (release builds have
//! no console). One previous file is kept (`foci.log.1`) once the log passes
//! 1 MiB. Panics are logged before the default hook runs. Logs never contain
//! keys or full window titles (see AGENTS.md invariants).

use std::fs::{File, OpenOptions};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tracing_subscriber::layer::SubscriberExt;
use tracing_subscriber::util::SubscriberInitExt;
use tracing_subscriber::{EnvFilter, fmt};

const MAX_BYTES: u64 = 1024 * 1024;

pub fn log_dir(data: &Path) -> PathBuf {
    data.join("logs")
}

fn open_rotated(dir: &Path) -> Option<File> {
    std::fs::create_dir_all(dir).ok()?;
    let path = dir.join("foci.log");
    if std::fs::metadata(&path).is_ok_and(|m| m.len() > MAX_BYTES) {
        let _ = std::fs::rename(&path, dir.join("foci.log.1"));
    }
    OpenOptions::new().create(true).append(true).open(path).ok()
}

pub fn init(data: &Path) {
    let filter = EnvFilter::try_from_env("FOCI_LOG").unwrap_or_else(|_| "info".into());
    let file = open_rotated(&log_dir(data))
        .map(|f| fmt::layer().with_ansi(false).with_writer(Mutex::new(f)));
    let _ = tracing_subscriber::registry()
        .with(filter)
        .with(fmt::layer().with_writer(std::io::stderr))
        .with(file)
        .try_init();
    let default = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        let what = info
            .payload()
            .downcast_ref::<&str>()
            .map(|s| (*s).to_string())
            .or_else(|| info.payload().downcast_ref::<String>().cloned())
            .unwrap_or_default();
        let at = info
            .location()
            .map(|l| format!("{}:{}", l.file(), l.line()))
            .unwrap_or_default();
        tracing::error!(
            thread = std::thread::current().name().unwrap_or("?"),
            "panic at {at}: {what}"
        );
        default(info);
    }));
    tracing::info!("foci {} starting", env!("CARGO_PKG_VERSION"));
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rotates_past_the_limit() {
        let dir = std::env::temp_dir().join(format!("foci-log-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap_or_else(|e| panic!("{e}"));
        std::fs::write(dir.join("foci.log"), vec![b'x'; (MAX_BYTES + 1) as usize])
            .unwrap_or_else(|e| panic!("{e}"));
        assert!(open_rotated(&dir).is_some());
        assert!(dir.join("foci.log.1").exists());
        assert_eq!(
            std::fs::metadata(dir.join("foci.log"))
                .map(|m| m.len())
                .ok(),
            Some(0)
        );
        let _ = std::fs::remove_dir_all(&dir);
    }
}
