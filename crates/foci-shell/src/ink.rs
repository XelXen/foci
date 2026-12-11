//! Adaptive ink (ADR 0002): one brightness number for the screen region behind
//! the glow. The region is downsampled by GDI to 8×8 in memory, averaged into a
//! single relative-luminance scalar and released; no pixels are kept, logged or
//! sent anywhere. Our own windows are excluded from capture, so the sample sees
//! what is beneath them.

/// Hysteresis so ink does not flip on mid-grey backgrounds.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct InkConfig {
    pub dark_above: f32,
    pub light_below: f32,
}

impl Default for InkConfig {
    fn default() -> Self {
        Self {
            dark_above: 0.6,
            light_below: 0.45,
        }
    }
}

/// `true` = draw with dark ink (the background is light).
pub fn next_ink(dark: bool, luminance: f32, c: InkConfig) -> bool {
    if dark {
        luminance >= c.light_below
    } else {
        luminance > c.dark_above
    }
}

/// Mean relative luminance (0–1) of BGRA pixels, sRGB-decoded.
pub fn mean_luminance(bgra: &[u8]) -> f32 {
    let lin = |c: u8| {
        let c = f32::from(c) / 255.0;
        if c <= 0.04045 {
            c / 12.92
        } else {
            ((c + 0.055) / 1.055).powf(2.4)
        }
    };
    let px = bgra.chunks_exact(4);
    let n = px.len().max(1) as f32;
    px.map(|p| 0.2126 * lin(p[2]) + 0.7152 * lin(p[1]) + 0.0722 * lin(p[0]))
        .sum::<f32>()
        / n
}

/// Sample the screen rectangle (physical px). `None` if GDI refuses.
#[cfg(windows)]
pub fn sample(left: i32, top: i32, width: i32, height: i32) -> Option<f32> {
    use windows::Win32::Graphics::Gdi::{
        BI_RGB, BITMAPINFO, BITMAPINFOHEADER, CreateCompatibleBitmap, CreateCompatibleDC,
        DIB_RGB_COLORS, DeleteDC, DeleteObject, GetDC, GetDIBits, HALFTONE, ReleaseDC, SRCCOPY,
        SelectObject, SetStretchBltMode, StretchBlt,
    };
    const N: i32 = 8;
    if width <= 0 || height <= 0 {
        return None;
    }
    // SAFETY: every handle acquired here is released before returning; the
    // buffer matches the 8×8×32-bit DIB requested from GetDIBits.
    unsafe {
        let screen = GetDC(None);
        if screen.is_invalid() {
            return None;
        }
        let mem = CreateCompatibleDC(Some(screen));
        let bmp = CreateCompatibleBitmap(screen, N, N);
        let old = SelectObject(mem, bmp.into());
        SetStretchBltMode(mem, HALFTONE);
        let ok = StretchBlt(
            mem,
            0,
            0,
            N,
            N,
            Some(screen),
            left,
            top,
            width,
            height,
            SRCCOPY,
        )
        .as_bool();
        let mut info = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: N,
                biHeight: -N,
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB.0,
                ..Default::default()
            },
            ..Default::default()
        };
        let mut buf = [0u8; (N * N * 4) as usize];
        let rows = if ok {
            GetDIBits(
                mem,
                bmp,
                0,
                N as u32,
                Some(buf.as_mut_ptr().cast()),
                &mut info,
                DIB_RGB_COLORS,
            )
        } else {
            0
        };
        SelectObject(mem, old);
        let _ = DeleteObject(bmp.into());
        let _ = DeleteDC(mem);
        ReleaseDC(None, screen);
        (rows == N).then(|| mean_luminance(&buf))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn luminance_of_flat_colors() {
        assert!(mean_luminance(&[0, 0, 0, 255].repeat(64)) < 0.001);
        assert!((mean_luminance(&[255, 255, 255, 255].repeat(64)) - 1.0).abs() < 0.001);
        // Pure green is much brighter than pure blue.
        assert!(mean_luminance(&[0, 255, 0, 255]) > 0.7);
        assert!(mean_luminance(&[255, 0, 0, 255]) < 0.1);
    }

    #[test]
    fn hysteresis() {
        let c = InkConfig::default();
        assert!(!next_ink(false, 0.55, c), "mid-grey stays light ink");
        assert!(next_ink(false, 0.7, c));
        assert!(next_ink(true, 0.5, c), "and stays dark until clearly dark");
        assert!(!next_ink(true, 0.3, c));
    }
}
