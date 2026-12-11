//! Writes the generated IPC bindings. Usage: export-bindings <out.ts>

use specta_typescript::Typescript;

fn main() {
    let out = std::env::args()
        .nth(1)
        .unwrap_or_else(|| "ui/src/bridge/bindings.ts".into());
    if let Err(e) = foci_desktop_lib::specta_builder().export(Typescript::default(), &out) {
        eprintln!("failed to export bindings to {out}: {e}");
        std::process::exit(1);
    }
    println!("wrote {out}");
}
