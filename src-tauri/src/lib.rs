mod ai;
mod commands;
mod core;
mod persistence;
mod platform;
mod services;

use std::sync::{Arc, Mutex, MutexGuard};
use std::time::Duration;

use rusqlite::Connection;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

use platform::EdgeWatch;
use services::settings as settings_service;

pub struct AppState {
    db: Mutex<Connection>,
    edge: Arc<EdgeWatch>,
    activity: Arc<services::activity::ActivityWatch>,
}

impl AppState {
    pub fn conn(&self) -> MutexGuard<'_, Connection> {
        // A poisoned lock still holds a usable connection; recovering keeps the
        // panel responsive instead of cascading a panic into every command.
        self.db
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }
}

fn url_for(role: &str) -> WebviewUrl {
    WebviewUrl::App(format!("index.html#{role}").into())
}

fn build_overlays(app: &AppHandle, settings: &settings_service::Settings) -> tauri::Result<()> {
    // Level 1: ambient edge. Click-through, never activates, never in the taskbar.
    let edge = WebviewWindowBuilder::new(app, "edge", url_for("edge"))
        .title("foci edge")
        .inner_size(10.0, 76.0)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(false)
        .focused(false)
        .visible(settings.edge_enabled)
        .build()?;
    let _ = edge.set_ignore_cursor_events(true);
    place_edge(&edge, 10);
    platform::set_no_activate(&edge);

    // Level 2: magnetic peek pill. Clickable, but does not steal focus.
    let peek = WebviewWindowBuilder::new(app, "peek", url_for("peek"))
        .title("foci peek")
        .inner_size(56.0, 268.0)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(false)
        .focused(false)
        .visible(false)
        .build()?;
    place_edge(&peek, 56);
    platform::set_no_activate(&peek);

    // Level 3: the modular panel. Focusable so its inputs work.
    let panel = WebviewWindowBuilder::new(app, "panel", url_for("panel"))
        .title("foci")
        .inner_size(412.0, 780.0)
        .min_inner_size(360.0, 520.0)
        .decorations(false)
        .transparent(true)
        .shadow(true)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(true)
        .focused(false)
        .visible(false)
        .build()?;
    place_edge(&panel, 412);

    // Pinned compact timer overlay.
    let pinned = WebviewWindowBuilder::new(app, "pinned", url_for("pinned"))
        .title("foci timer")
        .inner_size(84.0, 232.0)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(false)
        .focused(false)
        .visible(false)
        .build()?;
    place_edge(&pinned, 84);
    platform::set_no_activate(&pinned);

    Ok(())
}

fn place_edge(window: &WebviewWindow, width: u32) {
    let Ok(Some(monitor)) = window.primary_monitor() else {
        return;
    };
    let Ok(outer) = window.outer_size() else {
        return;
    };
    let origin = monitor.position();
    let size = monitor.size();
    let x = origin.x + size.width as i32 - width as i32;
    let y = origin.y + (size.height as i32 - outer.height as i32) / 2;
    let _ = window.set_position(tauri::PhysicalPosition::new(x, y.max(origin.y)));
}

fn start_reminder_tick(app: AppHandle) {
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_secs(20));
        let Some(state) = app.try_state::<AppState>() else {
            continue;
        };
        let now = core::now_ms();
        let due = {
            let db = state.conn();
            services::reminders::due(&db, now).unwrap_or_default()
        };
        if due.is_empty() {
            continue;
        }
        let notifications_enabled = {
            let db = state.conn();
            settings_service::load(&db).notifications_enabled
        };
        for reminder in due {
            let claimed = {
                let db = state.conn();
                services::reminders::mark_delivered(&db, &reminder.id, now).unwrap_or(false)
            };
            if !claimed {
                continue;
            }
            let _ = app.emit("foci://reminder", &reminder);
            if notifications_enabled {
                use tauri_plugin_notification::NotificationExt;
                let _ = app
                    .notification()
                    .builder()
                    .title("foci")
                    .body(&reminder.title)
                    .show();
            }
        }
        let _ = app.emit("foci://changed", ());
    });
}

fn install_tray(app: &AppHandle) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "open", "Open foci", true, None::<&str>)?;
    let peek = MenuItem::with_id(app, "peek", "Show peek", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &peek, &quit])?;

    let mut tray = TrayIconBuilder::with_id("foci-tray").tooltip("foci");
    // The icon comes from the bundle context so there is one source of truth.
    if let Some(icon) = app.default_window_icon().cloned() {
        tray = tray.icon(icon);
    }

    tray.menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open" => commands::show_panel(app),
            "peek" => commands::show_peek(app, 0.5),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let tauri::tray::TrayIconEvent::Click {
                button: tauri::tray::MouseButton::Left,
                button_state: tauri::tray::MouseButtonState::Up,
                ..
            } = event
            {
                commands::toggle_panel(tray.app_handle());
            }
        })
        .build(app)?;
    Ok(())
}

fn register_shortcuts(app: &AppHandle) {
    let panel = Shortcut::new(Some(Modifiers::CONTROL | Modifiers::SHIFT), Code::KeyF);
    // A taken shortcut must not stop the app: report it and keep going.
    if let Err(err) = app.global_shortcut().register(panel) {
        eprintln!("foci: global shortcut unavailable: {err}");
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, shortcut, event| {
                    if event.state() == ShortcutState::Pressed
                        && shortcut.matches(Modifiers::CONTROL | Modifiers::SHIFT, Code::KeyF)
                    {
                        commands::toggle_panel(app);
                    }
                })
                .build(),
        )
        .setup(|app| {
            let handle = app.handle().clone();
            let data_dir = handle.path().app_data_dir()?;
            let db_path = data_dir.join("foci.db");
            let mut connection = persistence::open(&db_path)?;
            persistence::migrations::migrate(&mut connection)?;

            // Restart / sleep recovery: close countdowns whose deadline passed
            // while the app was not running, crediting only up to the deadline.
            let recovered = services::sessions::reconcile(&connection, core::now_ms())?;

            let settings = settings_service::load(&connection);
            let edge = Arc::new(EdgeWatch::default());
            edge.configure(settings.edge_enabled, settings.edge_activation_px as i32);

            let activity = Arc::new(services::activity::ActivityWatch::new());
            activity.configure(
                settings.observation_enabled,
                settings.foreground_titles,
                settings.excluded_app_list(),
            );

            app.manage(AppState {
                db: Mutex::new(connection),
                edge: edge.clone(),
                activity: activity.clone(),
            });

            build_overlays(&handle, &settings)?;
            platform::start_edge_watch(handle.clone(), edge);
            services::activity::spawn_sampler(activity);
            start_reminder_tick(handle.clone());
            install_tray(&handle)?;
            register_shortcuts(&handle);

            if !recovered.is_empty() {
                let _ = handle.emit("foci://recovered", recovered.len());
            }

            commands::show_panel(&handle);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::bootstrap,
            commands::task_create,
            commands::task_set_status,
            commands::task_rename,
            commands::task_delete,
            commands::task_reorder,
            commands::session_start,
            commands::session_pause,
            commands::session_resume,
            commands::session_extend,
            commands::session_finish,
            commands::session_abandon,
            commands::reminder_create,
            commands::reminder_cancel,
            commands::settings_set,
            commands::layout_save,
            commands::edge_configure,
            commands::focus_explain,
            commands::focus_allow_current,
            commands::ai_ask,
            commands::ai_tool_execute,
            commands::data_export,
            commands::data_delete_all,
            commands::ui_open_panel,
            commands::ui_close_panel,
            commands::ui_toggle_panel,
            commands::ui_pin,
            commands::ui_unpin,
            commands::ui_show_peek,
            commands::ui_hide_peek,
        ])
        .run(tauri::generate_context!())
        .expect("foci failed to start");
}
