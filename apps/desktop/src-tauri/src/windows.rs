//! Native window placement. Windows are fixed-size and never animated natively
//! (PROMPT.md §8): all motion happens inside the webviews.

use tauri::{App, Manager, PhysicalPosition, WebviewUrl, WebviewWindowBuilder};

pub fn setup(app: &mut App) -> tauri::Result<()> {
    if let Some(glow) = app.get_webview_window("glow") {
        glow.set_ignore_cursor_events(true)?;
        if let Some(monitor) = glow.primary_monitor()? {
            let area = monitor.work_area();
            let size = glow.outer_size()?;
            let x = area.position.x + area.size.width as i32 - size.width as i32;
            let y = area.position.y + (area.size.height as i32 - size.height as i32) / 2;
            glow.set_position(PhysicalPosition::new(x, y))?;
        }
        glow.show()?;
    }
    if cfg!(debug_assertions) && std::env::var_os("FOCI_NO_DEV").is_none() {
        WebviewWindowBuilder::new(app, "dev", WebviewUrl::App("dev.html".into()))
            .title("foci · dev")
            .inner_size(1100.0, 760.0)
            .build()?;
    }
    Ok(())
}
