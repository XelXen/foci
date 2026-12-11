//! Glass spike (ADR 0002): `FOCI_SPIKE=glass:<light|dark|busy>` opens a backdrop
//! and several glass variants side by side for screenshots and GPU measurement.

use tauri::utils::config::WindowEffectsConfig;
use tauri::window::Effect;
use tauri::{App, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

struct Variant {
    label: &'static str,
    shape: &'static str,
    effect: Option<Effect>,
    region: bool,
    tint: &'static str,
}

const VARIANTS: &[Variant] = &[
    Variant {
        label: "pill-acrylic-rgn",
        shape: "pill",
        effect: Some(Effect::Acrylic),
        region: true,
        tint: "none",
    },
    Variant {
        label: "pill-mica-rgn",
        shape: "pill",
        effect: Some(Effect::Mica),
        region: true,
        tint: "none",
    },
    Variant {
        label: "pill-blur-rgn",
        shape: "pill",
        effect: Some(Effect::Blur),
        region: true,
        tint: "none",
    },
    Variant {
        label: "pill-css-only",
        shape: "pill",
        effect: None,
        region: false,
        tint: "css",
    },
    Variant {
        label: "panel-acrylic-rgn",
        shape: "panel",
        effect: Some(Effect::Acrylic),
        region: true,
        tint: "none",
    },
    Variant {
        label: "panel-acrylic-dwm",
        shape: "panel",
        effect: Some(Effect::Acrylic),
        region: false,
        tint: "none",
    },
];

pub fn glass(app: &mut App, backdrop: &str) -> tauri::Result<()> {
    let monitor = app.primary_monitor()?.ok_or(tauri::Error::WindowNotFound)?;
    let scale = monitor.scale_factor();
    let area = monitor.work_area();
    let (aw, ah) = (
        area.size.width as f64 / scale,
        area.size.height as f64 / scale,
    );
    let (ax, ay) = (
        area.position.x as f64 / scale,
        area.position.y as f64 / scale,
    );
    let bw = 1100.0_f64.min(aw);

    WebviewWindowBuilder::new(
        app,
        "spike-bg",
        WebviewUrl::App(format!("spike.html?mode=backdrop&b={backdrop}").into()),
    )
    .decorations(false)
    .always_on_top(true)
    .skip_taskbar(true)
    .focused(false)
    .position(ax + aw - bw, ay)
    .inner_size(bw, ah)
    .additional_browser_args(crate::BROWSER_ARGS)
    .build()?;

    let mut x = ax + aw - bw + 40.0;
    for v in VARIANTS {
        let (w, h) = if v.shape == "pill" {
            (44.0, 150.0)
        } else {
            (300.0, 420.0)
        };
        let url = format!(
            "spike.html?mode=glass&shape={}&label={}&tint={}",
            v.shape, v.label, v.tint
        );
        let mut b = WebviewWindowBuilder::new(app, v.label, WebviewUrl::App(url.into()))
            .additional_browser_args(crate::BROWSER_ARGS)
            .decorations(false)
            .transparent(true)
            .shadow(false)
            .always_on_top(true)
            .skip_taskbar(true)
            .focused(false)
            .resizable(false)
            .inner_size(w, h)
            .position(x, ay + if v.shape == "pill" { 120.0 } else { 360.0 });
        if let Some(effect) = v.effect {
            b = b.effects(WindowEffectsConfig {
                effects: vec![effect],
                state: None,
                radius: None,
                color: None,
                interactive: false,
            });
        }
        let win = b.build()?;
        if v.label == "panel-acrylic-dwm" {
            // The panel is opened by an explicit click, so it may take focus: test active Acrylic.
            win.set_focus()?;
        }
        if v.region {
            shape(&win, if v.shape == "pill" { 22.0 } else { 28.0 }, scale)?;
        }
        x += if v.shape == "pill" { 90.0 } else { 0.0 };
        if v.label == "panel-acrylic-rgn" {
            x += 340.0;
        }
    }
    Ok(())
}

fn shape(win: &WebviewWindow, radius: f64, scale: f64) -> tauri::Result<()> {
    let size = win.outer_size()?;
    let raw = win.hwnd()?.0 as isize;
    let ok = foci_shell::win::set_round_region(
        raw,
        size.width as i32,
        size.height as i32,
        (radius * scale).round() as i32,
    );
    tracing::info!(
        "{}: region {}x{} r={} ok={ok}",
        win.label(),
        size.width,
        size.height,
        radius * scale
    );
    Ok(())
}
