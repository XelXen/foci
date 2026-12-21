//! Tray icon and menu: the always-available way in and out.

use crate::commands::{Shared, broadcast, lock};
use crate::model::Surface;
use crate::shell;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager};

pub fn build(app: &AppHandle) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "open", "Open foci", true, Some("CmdOrCtrl+Alt+F"))?;
    let start = MenuItem::with_id(app, "start", "Start focus", true, None::<&str>)?;
    let brk = MenuItem::with_id(app, "break", "Take a break", true, None::<&str>)?;
    let end = MenuItem::with_id(app, "end", "End session", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit foci", true, None::<&str>)?;
    let sep = PredefinedMenuItem::separator(app)?;
    let menu = Menu::with_items(app, &[&open, &start, &brk, &end, &sep, &quit])?;
    let mut tray = TrayIconBuilder::with_id("foci")
        .tooltip("foci")
        .menu(&menu)
        .show_menu_on_left_click(false);
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.on_menu_event(|app, ev| {
        let rt = app.state::<Shared>().inner().clone();
        match ev.id().as_ref() {
            "open" => shell::show(app, Surface::Panel),
            "start" => {
                let intent = lock(&rt).state().suggested_intent.unwrap_or_default();
                lock(&rt).start_session(intent, None, None);
                broadcast(app, &rt);
                shell::show(app, Surface::Panel);
            }
            "break" => {
                let hatch = lock(&rt).start_break(None);
                crate::commands_deep::emit_hatch(app, hatch);
                broadcast(app, &rt);
            }
            "end" => {
                let ended = lock(&rt).end_session();
                if let Some((recap, id)) = ended {
                    crate::ai_service::summarize_session(app, id, recap);
                }
                broadcast(app, &rt);
            }
            "quit" => app.exit(0),
            _ => {}
        }
    })
    .on_tray_icon_event(|tray, ev| {
        if let TrayIconEvent::Click {
            button: MouseButton::Left,
            button_state: MouseButtonState::Up,
            ..
        } = ev
        {
            shell::toggle_panel(tray.app_handle());
        }
    })
    .build(app)?;
    Ok(())
}
