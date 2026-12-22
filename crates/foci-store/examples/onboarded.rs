//! A data folder of somebody who is past the first run, for `scripts/perf.ps1`.

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let dir = std::path::PathBuf::from(std::env::args().nth(1).ok_or("which folder?")?);
    std::fs::create_dir_all(&dir)?;
    let store = foci_store::Store::open(&dir.join("foci-data.db"))?;
    store.set("settings", &serde_json::json!({ "onboarded": true }))?;
    Ok(())
}
