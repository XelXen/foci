//! The shell around the webviews: placement, surfaces (pill/panel), the edge
//! push thread, quiet mode, capture exclusion. Native windows are fixed-size
//! and never animated; webviews animate in response to `SurfaceChanged`.

use crate::commands::{Shared, SurfaceChanged, lock};
use crate::model::Surface;
use foci_shell::edge_push::{EdgeConfig, EdgeInput, EdgeMonitor, EdgePush};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager, PhysicalPosition, WebviewWindow};
use tauri_specta::Event;

/// The capsule inside the (wider, transparent) pill window, right-aligned. Logical px.
const CAPSULE_W: f64 = 48.0;
const CAPSULE_H: f64 = 164.0;
const CAPSULE_MARGIN: f64 = 12.0;
const RETRACT_AFTER: Duration = Duration::from_millis(1200);
const NEAR_PX: f64 = 160.0;

#[derive(Debug, Default)]
struct Geom {
    /// Physical px of the work area of the glow's monitor.
    right: i32,
    top: i32,
    bottom: i32,
    center_y: i32,
    scale: f64,
}

#[derive(Debug, Default)]
struct PillState {
    visible: bool,
    pinned: bool,
    left_at: Option<Instant>,
    interactive: bool,
    near: bool,
}

static GEOM: Mutex<Option<Geom>> = Mutex::new(None);
static PILL: Mutex<PillState> = Mutex::new(PillState {
    visible: false,
    pinned: false,
    left_at: None,
    interactive: false,
    near: false,
});

fn win(app: &AppHandle, label: &str) -> Option<WebviewWindow> {
    app.get_webview_window(label)
}

/// Place glow, pill and panel at the right edge of the primary monitor's work area.
pub fn place(app: &AppHandle) -> tauri::Result<()> {
    let Some(glow) = win(app, "glow") else {
        return Ok(());
    };
    let Some(monitor) = glow.primary_monitor()? else {
        return Ok(());
    };
    let area = monitor.work_area();
    let scale = monitor.scale_factor();
    let right = area.position.x + area.size.width as i32;
    let center_y = area.position.y + area.size.height as i32 / 2;
    *GEOM.lock().unwrap_or_else(|p| p.into_inner()) = Some(Geom {
        right,
        top: area.position.y,
        bottom: area.position.y + area.size.height as i32,
        center_y,
        scale,
    });

    for label in ["glow", "pill", "panel"] {
        let Some(w) = win(app, label) else { continue };
        if label == "panel" {
            let h = (area.size.height as f64 / scale * 0.72).round();
            w.set_size(tauri::LogicalSize::new(420.0, h))?;
        }
        let size = w.outer_size()?;
        w.set_position(PhysicalPosition::new(
            right - size.width as i32,
            center_y - size.height as i32 / 2,
        ))?;
        exclude_from_capture(&w);
    }
    glow.set_ignore_cursor_events(true)?;
    if let Some(p) = win(app, "pill") {
        p.set_ignore_cursor_events(true)?;
    }
    Ok(())
}

fn exclude_from_capture(w: &WebviewWindow) {
    // Debug builds may opt out so screenshots can verify the UI.
    if cfg!(debug_assertions) && std::env::var_os("FOCI_ALLOW_CAPTURE").is_some() {
        return;
    }
    #[cfg(windows)]
    if let Ok(h) = w.hwnd()
        && !foci_shell::win::exclude_from_capture(h.0 as isize)
    {
        tracing::info!("{}: capture exclusion unavailable", w.label());
    }
}

fn emit_surface(app: &AppHandle, surface: Surface, visible: bool, near: bool) {
    let _ = SurfaceChanged {
        surface,
        visible,
        near,
    }
    .emit(app);
}

pub fn show(app: &AppHandle, surface: Surface) {
    match surface {
        Surface::Pill => {
            let mut p = PILL.lock().unwrap_or_else(|e| e.into_inner());
            p.left_at = None;
            if p.visible {
                return;
            }
            p.visible = true;
            if let Some(w) = win(app, "pill") {
                let _ = w.show();
            }
            emit_surface(app, Surface::Pill, true, true);
        }
        Surface::Panel => {
            if let Some(w) = win(app, "panel") {
                let _ = w.show();
                // Opened by an explicit click/hotkey, so it may take focus (Esc, typing).
                let _ = w.set_focus();
            }
            emit_surface(app, Surface::Panel, true, true);
            let pinned = PILL.lock().map(|p| p.pinned).unwrap_or(false);
            if !pinned {
                hide(app, Surface::Pill);
            }
        }
    }
}

pub fn hide(app: &AppHandle, surface: Surface) {
    let label = match surface {
        Surface::Pill => {
            let mut p = PILL.lock().unwrap_or_else(|e| e.into_inner());
            if p.pinned || !p.visible {
                return;
            }
            p.visible = false;
            p.interactive = false;
            "pill"
        }
        Surface::Panel => "panel",
    };
    emit_surface(app, surface, false, false);
    // Let the webview play its exit animation, then hide the native window.
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(360));
        if let Some(w) = win(&app, label) {
            let still_hidden = label != "pill" || !PILL.lock().map(|p| p.visible).unwrap_or(false);
            if still_hidden {
                let _ = w.hide();
                if label == "pill" {
                    let _ = w.set_ignore_cursor_events(true);
                }
            }
        }
    });
}

pub fn toggle_panel(app: &AppHandle) {
    let open = win(app, "panel")
        .and_then(|w| w.is_visible().ok())
        .unwrap_or(false);
    if open {
        hide(app, Surface::Panel)
    } else {
        show(app, Surface::Panel)
    }
}

/// Pinned pill replaces the glow (the pill draws its own halo).
pub fn apply_pinned(app: &AppHandle, pinned: bool) {
    {
        let mut p = PILL.lock().unwrap_or_else(|e| e.into_inner());
        p.pinned = pinned;
    }
    if pinned {
        show(app, Surface::Pill);
        if let Some(g) = win(app, "glow") {
            let _ = g.hide();
        }
    } else {
        if let Some(g) = win(app, "glow") {
            let _ = g.show();
        }
        PILL.lock()
            .map(|mut p| p.left_at = Some(Instant::now()))
            .ok();
    }
}

pub fn apply_autostart(app: &AppHandle, on: bool) {
    use tauri_plugin_autostart::ManagerExt;
    let al = app.autolaunch();
    let res = if on { al.enable() } else { al.disable() };
    if let Err(e) = res {
        tracing::info!("autostart change failed: {e}");
    }
}

/// Capsule rect in physical px (left, top, right, bottom).
fn capsule_rect(g: &Geom) -> (f64, f64, f64, f64) {
    let r = g.right as f64 - CAPSULE_MARGIN * g.scale;
    let l = r - CAPSULE_W * g.scale;
    let t = g.center_y as f64 - CAPSULE_H * g.scale / 2.0;
    (l, t, r, t + CAPSULE_H * g.scale)
}

/// Edge push → pill; hit-testing so only the capsule takes clicks; retract after leaving.
pub fn spawn_edge_thread(app: AppHandle, rt: Shared) {
    #[cfg(windows)]
    std::thread::Builder::new()
        .name("foci-edge-logic".into())
        .spawn(move || {
            let rx = foci_shell::win_input::listen();
            let mut det = EdgePush::new(EdgeConfig::default());
            let mut last_cursor = (0i32, 0i32);
            loop {
                let ev = rx.recv_timeout(Duration::from_millis(200));
                let (anywhere, quiet) = {
                    let r = lock(&rt);
                    (r.settings.edge_band_anywhere, r.quiet)
                };
                let geom = GEOM.lock().ok().and_then(|g| {
                    g.as_ref()
                        .map(|g| (g.right, g.top, g.bottom, g.center_y, g.scale))
                });
                let Some((right, top, bottom, center_y, scale)) = geom else {
                    continue;
                };
                if let Ok(ev) = ev {
                    if let EdgeInput::Cursor { x, y, .. } = ev {
                        last_cursor = (x, y);
                    }
                    let base = EdgeConfig::default();
                    let cfg = EdgeConfig {
                        band_half: (!anywhere).then_some((220.0 * scale) as i32),
                        threshold: base.threshold * scale.max(1.0),
                        ..base
                    };
                    if det.config() != cfg {
                        det = EdgePush::new(cfg);
                    }
                    let m = EdgeMonitor {
                        right,
                        top,
                        bottom,
                        band_center: center_y,
                        open_right: false,
                    };
                    if !quiet && det.feed(ev, &m).is_some() {
                        show(&app, Surface::Pill);
                    }
                }
                track_pill_cursor(
                    &app,
                    last_cursor,
                    &Geom {
                        right,
                        top,
                        bottom,
                        center_y,
                        scale,
                    },
                );
            }
        })
        .map_err(|e| tracing::error!("edge thread: {e}"))
        .ok();
}

fn track_pill_cursor(app: &AppHandle, (x, y): (i32, i32), g: &Geom) {
    let (l, t, r, b) = capsule_rect(g);
    let (fx, fy) = (x as f64, y as f64);
    let inside = fx >= l && fx <= r + CAPSULE_MARGIN * g.scale && fy >= t && fy <= b;
    let dx = (l - fx).max(0.0).max(fx - r);
    let dy = (t - fy).max(0.0).max(fy - b);
    let near = (dx * dx + dy * dy).sqrt() <= NEAR_PX * g.scale;
    let mut p = PILL.lock().unwrap_or_else(|e| e.into_inner());
    if !p.visible {
        return;
    }
    if inside != p.interactive {
        p.interactive = inside;
        if let Some(w) = win(app, "pill") {
            let _ = w.set_ignore_cursor_events(!inside);
        }
    }
    if p.pinned && near != p.near {
        p.near = near;
        emit_surface(app, Surface::Pill, true, near);
    }
    if !p.pinned {
        if near {
            p.left_at = None;
        } else if p.left_at.is_none() {
            p.left_at = Some(Instant::now());
        } else if p.left_at.is_some_and(|t| t.elapsed() >= RETRACT_AFTER) {
            drop(p);
            hide(app, Surface::Pill);
        }
    }
}

/// Presentations / fullscreen games: hide everything (PLAN.md §1.5).
pub fn spawn_quiet_thread(app: AppHandle, rt: Shared) {
    std::thread::Builder::new()
        .name("foci-quiet".into())
        .spawn(move || {
            loop {
                std::thread::sleep(Duration::from_secs(5));
                #[cfg(windows)]
                let quiet = foci_shell::win::should_stay_quiet();
                #[cfg(not(windows))]
                let quiet = false;
                let changed = {
                    let mut r = lock(&rt);
                    let changed = r.quiet != quiet;
                    r.quiet = quiet;
                    changed
                };
                if changed {
                    let pinned = PILL.lock().map(|p| p.pinned).unwrap_or(false);
                    for label in ["glow", "pill"] {
                        if let Some(w) = win(&app, label) {
                            let visible_normally =
                                (label == "glow" && !pinned) || (label == "pill" && pinned);
                            let _ = if quiet || !visible_normally {
                                w.hide()
                            } else {
                                w.show()
                            };
                        }
                    }
                    tracing::info!("quiet mode {}", if quiet { "on" } else { "off" });
                }
            }
        })
        .map_err(|e| tracing::error!("quiet thread: {e}"))
        .ok();
}

/// Called once the pill window is ready.
pub fn restore_pinned(app: &AppHandle, rt: &Shared) {
    let pinned = lock(rt).pinned.is_some();
    if pinned {
        apply_pinned(app, true);
    }
}
