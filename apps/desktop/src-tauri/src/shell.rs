//! The shell around the webviews: placement, surfaces (pill/panel), the edge
//! push thread, quiet mode, capture exclusion. Native windows are fixed-size
//! and never animated; webviews animate in response to `SurfaceChanged`.

use crate::commands::{Shared, SurfaceChanged, lock};
use crate::model::Surface;
use foci_shell::edge_push::{EdgeConfig, EdgeInput, EdgeMonitor, EdgePush};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, MutexGuard};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager, PhysicalPosition, WebviewWindow};
use tauri_specta::Event;

/// The capsule inside the (wider, transparent) pill window, right-aligned, and the
/// message to the left of it. Logical px; the same numbers are in `Pill.css`.
const CAPSULE_W: f64 = 48.0;
const CAPSULE_H: f64 = 164.0;
const CAPSULE_MARGIN: f64 = 12.0;
const MESSAGE_W: f64 = 214.0;
const MESSAGE_H: f64 = 112.0;
const MESSAGE_GAP: f64 = 10.0;
const PANEL_W: f64 = 420.0;
const RETRACT_AFTER: Duration = Duration::from_millis(1200);
/// How long the pill stays out when it has something to say (`useNotice` in the UI),
/// and at least this long after the cursor leaves the message.
const SAY_FOR: Duration = Duration::from_secs(9);
const LINGER: Duration = Duration::from_millis(1500);
const NEAR_PX: f64 = 160.0;
/// The webviews play their way out before the native window goes.
const EXIT: Duration = Duration::from_millis(360);

#[derive(Debug, Default, Clone, Copy, PartialEq)]
struct Geom {
    /// Physical px of the work area of the glow's monitor.
    right: i32,
    top: i32,
    bottom: i32,
    center_y: i32,
    scale: f64,
    /// The cursor can go on past the right edge: another monitor, or the taskbar.
    open_right: bool,
}

#[derive(Debug, Default)]
struct PillState {
    visible: bool,
    pinned: bool,
    left_at: Option<Instant>,
    /// A message is beside it until then.
    says_until: Option<Instant>,
    interactive: bool,
    near: bool,
}

/// Whether the panel is meant to be open. Its window goes a moment after it closed.
#[derive(Debug, Default)]
struct PanelState {
    open: bool,
    closed_at: Option<Instant>,
}

impl PanelState {
    /// Losing the focus closes the panel. What took it may have been the click on the
    /// pinned pill or the tray icon that arrives right after, and that click closes too.
    fn click_opens(&self) -> bool {
        !self.open && self.closed_at.is_none_or(|t| t.elapsed() >= EXIT)
    }
}

static GEOM: Mutex<Option<Geom>> = Mutex::new(None);
static PANEL: Mutex<PanelState> = Mutex::new(PanelState {
    open: false,
    closed_at: None,
});
/// A presentation or a fullscreen game: stay out of sight.
static QUIET: AtomicBool = AtomicBool::new(false);
static PILL: Mutex<PillState> = Mutex::new(PillState {
    visible: false,
    pinned: false,
    left_at: None,
    says_until: None,
    interactive: false,
    near: false,
});

fn win(app: &AppHandle, label: &str) -> Option<WebviewWindow> {
    app.get_webview_window(label)
}

fn held<T>(m: &'static Mutex<T>) -> MutexGuard<'static, T> {
    m.lock().unwrap_or_else(|p| p.into_inner())
}

/// Most of a tall screen, and on a short one (1080p at 150% is only 672 high) as much
/// as the panel's content wants, with a little air above and below.
fn panel_height(screen: f64) -> f64 {
    (screen * 0.72).max(680.0).min(screen - 24.0).round()
}

/// The right edge of the primary monitor as it is now.
fn geometry(glow: &WebviewWindow) -> tauri::Result<Option<Geom>> {
    let Some(monitor) = glow.primary_monitor()? else {
        return Ok(None);
    };
    let area = monitor.work_area();
    let right = area.position.x + area.size.width as i32;
    let center_y = area.position.y + area.size.height as i32 / 2;
    let edge = monitor.position().x + monitor.size().width as i32;
    let beside = glow.available_monitors()?.iter().any(|m| {
        let top = m.position().y;
        m.position().x == edge && (top..top + m.size().height as i32).contains(&center_y)
    });
    Ok(Some(Geom {
        right,
        top: area.position.y,
        bottom: area.position.y + area.size.height as i32,
        center_y,
        scale: monitor.scale_factor(),
        open_right: beside || right < edge,
    }))
}

/// Put glow, pill and panel at the right edge of the primary monitor's work area,
/// if they are not there already. Called again as screens come, go and change.
pub fn place(app: &AppHandle) -> tauri::Result<()> {
    let Some(glow) = win(app, "glow") else {
        return Ok(());
    };
    let Some(g) = geometry(&glow)? else {
        return Ok(());
    };
    if held(&GEOM).replace(g) == Some(g) {
        return Ok(());
    }
    for label in ["glow", "pill", "panel"] {
        let Some(w) = win(app, label) else { continue };
        if label == "panel" {
            let h = panel_height(f64::from(g.bottom - g.top) / g.scale);
            w.set_size(tauri::LogicalSize::new(PANEL_W, h))?;
        }
        let size = w.outer_size()?;
        w.set_position(PhysicalPosition::new(
            g.right - size.width as i32,
            g.center_y - size.height as i32 / 2,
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
            let mut p = held(&PILL);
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
            held(&PANEL).open = true;
            if let Some(w) = win(app, "panel") {
                let _ = w.show();
                // Opened by an explicit click/hotkey, so it may take focus (Esc, typing).
                let _ = w.set_focus();
            }
            emit_surface(app, Surface::Panel, true, true);
            if !held(&PILL).pinned {
                hide(app, Surface::Pill);
            }
        }
    }
}

/// Bring the pill out for a message. Not while the panel is open, which shows the
/// news itself, nor in quiet mode. Returns whether it came out.
pub fn announce(app: &AppHandle) -> bool {
    if held(&PANEL).open || QUIET.load(Ordering::Relaxed) {
        return false;
    }
    show(app, Surface::Pill);
    held(&PILL).says_until = Some(Instant::now() + SAY_FOR);
    true
}

pub fn hide(app: &AppHandle, surface: Surface) {
    let label = match surface {
        Surface::Pill => {
            let mut p = held(&PILL);
            p.says_until = None;
            if p.pinned || !p.visible {
                return;
            }
            p.visible = false;
            p.interactive = false;
            "pill"
        }
        Surface::Panel => {
            let mut p = held(&PANEL);
            if !std::mem::take(&mut p.open) {
                return;
            }
            p.closed_at = Some(Instant::now());
            "panel"
        }
    };
    emit_surface(app, surface, false, false);
    // Let the webview play its exit animation, then hide the native window.
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(EXIT);
        let back = match surface {
            Surface::Pill => held(&PILL).visible,
            Surface::Panel => held(&PANEL).open,
        };
        let Some(w) = win(&app, label).filter(|_| !back) else {
            return;
        };
        let _ = w.hide();
        if surface == Surface::Pill {
            let _ = w.set_ignore_cursor_events(true);
        }
    });
}

/// A click on the pill or the tray icon, or the hotkey.
pub fn toggle_panel(app: &AppHandle) {
    if held(&PANEL).click_opens() {
        show(app, Surface::Panel)
    } else {
        hide(app, Surface::Panel)
    }
}

/// Pinned pill replaces the glow (the pill draws its own halo).
pub fn apply_pinned(app: &AppHandle, pinned: bool) {
    held(&PILL).pinned = pinned;
    if pinned {
        show(app, Surface::Pill);
        if let Some(g) = win(app, "glow") {
            let _ = g.hide();
        }
    } else {
        if let Some(g) = win(app, "glow") {
            let _ = g.show();
        }
        held(&PILL).left_at = Some(Instant::now());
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

/// The message beside the capsule, gap included so the cursor can cross it.
fn message_rect(g: &Geom) -> (f64, f64, f64, f64) {
    let (r, ..) = capsule_rect(g);
    let t = g.center_y as f64 - MESSAGE_H * g.scale / 2.0;
    let l = r - (MESSAGE_GAP + MESSAGE_W) * g.scale;
    (l, t, r, t + MESSAGE_H * g.scale)
}

/// Edge push → pill; hit-testing so only what can be seen takes clicks; retract
/// after leaving.
pub fn spawn_edge_thread(app: AppHandle, rt: Shared) {
    #[cfg(windows)]
    std::thread::Builder::new()
        .name("foci-edge-logic".into())
        .spawn(move || {
            let rx = foci_shell::win_input::listen();
            let mut det = EdgePush::new(EdgeConfig::default());
            let mut last_cursor = (0i32, 0i32);
            let mut last_move = Instant::now();
            loop {
                let ev = rx.recv_timeout(Duration::from_millis(200));
                let (anywhere, quiet) = {
                    let r = lock(&rt);
                    (r.settings.edge_band_anywhere, r.quiet)
                };
                let Some(g) = *held(&GEOM) else {
                    continue;
                };
                let base = EdgeConfig::default();
                let cfg = EdgeConfig {
                    band_half: (!anywhere).then_some((220.0 * g.scale) as i32),
                    threshold: base.threshold * g.scale.max(1.0),
                    ..base
                };
                if det.config() != cfg {
                    det = EdgePush::new(cfg);
                }
                let m = EdgeMonitor {
                    right: g.right,
                    top: g.top,
                    bottom: g.bottom,
                    band_center: g.center_y,
                    open_right: g.open_right,
                };
                let reveal = match ev {
                    Ok(ev) => {
                        if let EdgeInput::Cursor { x, y, .. } = ev {
                            last_cursor = (x, y);
                            last_move = Instant::now();
                        }
                        det.feed(ev, &m)
                    }
                    Err(_) => det.rest(last_move.elapsed().as_millis() as u64, &m),
                };
                if reveal.is_some() && !quiet {
                    show(&app, Surface::Pill);
                }
                track_pill_cursor(&app, last_cursor, &g);
            }
        })
        .map_err(|e| tracing::error!("edge thread: {e}"))
        .ok();
}

fn track_pill_cursor(app: &AppHandle, (x, y): (i32, i32), g: &Geom) {
    let (l, t, r, b) = capsule_rect(g);
    let (fx, fy) = (x as f64, y as f64);
    let on_capsule = fx >= l && fx <= r + CAPSULE_MARGIN * g.scale && fy >= t && fy <= b;
    let dx = (l - fx).max(0.0).max(fx - r);
    let dy = (t - fy).max(0.0).max(fy - b);
    let near = (dx * dx + dy * dy).sqrt() <= NEAR_PX * g.scale;
    let mut p = held(&PILL);
    if !p.visible {
        return;
    }
    let now = Instant::now();
    let says = p.says_until.is_some_and(|until| now < until);
    let (ml, mt, mr, mb) = message_rect(g);
    let on_message = says && fx >= ml && fx <= mr && fy >= mt && fy <= mb;
    if on_message {
        p.says_until = p.says_until.max(Some(now + LINGER));
    }
    let inside = on_capsule || on_message;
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
        if near || says {
            p.left_at = None;
        } else if p.left_at.is_none() {
            p.left_at = Some(Instant::now());
        } else if p.left_at.is_some_and(|t| t.elapsed() >= RETRACT_AFTER) {
            drop(p);
            hide(app, Surface::Pill);
        }
    }
}

/// Every few seconds: hide everything for presentations and fullscreen games, and
/// follow screens that were plugged in, turned or rescaled.
pub fn spawn_watch_thread(app: AppHandle, rt: Shared) {
    std::thread::Builder::new()
        .name("foci-watch".into())
        .spawn(move || {
            loop {
                std::thread::sleep(Duration::from_secs(5));
                if let Err(e) = place(&app) {
                    tracing::warn!("could not place the windows: {e}");
                }
                #[cfg(windows)]
                let quiet = foci_shell::win::should_stay_quiet();
                #[cfg(not(windows))]
                let quiet = false;
                let changed = {
                    let mut r = lock(&rt);
                    let changed = r.quiet != quiet;
                    r.quiet = quiet;
                    QUIET.store(quiet, Ordering::Relaxed);
                    changed
                };
                if changed {
                    let pinned = held(&PILL).pinned;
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
        .map_err(|e| tracing::error!("watch thread: {e}"))
        .ok();
}

/// Called once the pill window is ready.
pub fn restore_pinned(app: &AppHandle, rt: &Shared) {
    if lock(rt).pinned {
        apply_pinned(app, true);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_click_that_closed_the_panel_does_not_open_it_again() {
        let panel = |open, closed_ms: Option<u64>| PanelState {
            open,
            closed_at: closed_ms
                .and_then(|ms| Instant::now().checked_sub(Duration::from_millis(ms))),
        };
        assert!(panel(false, None).click_opens());
        assert!(!panel(true, None).click_opens());
        assert!(!panel(false, Some(100)).click_opens());
        assert!(panel(false, Some(1_000)).click_opens());
    }

    #[test]
    fn the_panel_is_never_cramped_and_never_off_the_screen() {
        for (screen, want) in [
            (1392.0, 1002.0), // 1440p
            (1032.0, 743.0),  // 1080p
            (816.0, 680.0),   // 1080p at 125%
            (672.0, 648.0),   // 1080p at 150%
            (566.0, 542.0),   // 768p at 125%
        ] {
            assert_eq!(panel_height(screen), want, "a screen {screen} high");
        }
    }
}
