//! Which site a browser shows, read from its address bar with UI Automation (ADR 0004),
//! and whether the window is a private one. Only the site is kept. The first look into
//! a window is slow, so all of it happens on a thread of its own: whoever asks waits a
//! moment for the answer, and one that comes later follows as an event.

use crate::windows::micros;
use crate::{Sensed, Timing};
use foci_core::activity::domain_of;
use foci_core::{ActivityEvent, ActivityKind, Millis, WindowInfo};
use std::collections::HashMap;
use std::sync::Arc;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::mpsc::{self, Receiver, Sender};
use std::time::{Duration, Instant};
use windows::Win32::Foundation::HWND;
use windows::Win32::System::Com::{
    CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED, CoCreateInstance, CoInitializeEx,
};
use windows::Win32::System::Variant::VARIANT;
use windows::Win32::UI::Accessibility::{
    CUIAutomation, IUIAutomation, IUIAutomationElement, IUIAutomationValuePattern,
    TreeScope_Children, TreeScope_Descendants, UIA_ClassNamePropertyId, UIA_ControlTypePropertyId,
    UIA_EditControlTypeId, UIA_ValuePatternId,
};
use windows::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, IsWindow};
use windows::core::Interface;

/// What a browser window shows.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Page {
    pub domain: Option<String>,
    pub private: bool,
}

struct UrlJob {
    hwnd: isize,
    seq: u64,
    window: WindowInfo,
    reply: Sender<Option<Page>>,
}

/// The thread that reads address bars.
pub struct UrlWorker {
    jobs: Sender<UrlJob>,
    latest: Arc<AtomicU64>,
}

impl UrlWorker {
    pub fn spawn(out: Sender<Sensed>, epoch: Instant) -> Option<Self> {
        let (jobs, rx) = mpsc::channel::<UrlJob>();
        let latest = Arc::new(AtomicU64::new(0));
        let seen = latest.clone();
        std::thread::Builder::new()
            .name("foci-url".into())
            .spawn(move || url_worker(rx, out, epoch, seen))
            .map_err(|e| tracing::info!("URL worker unavailable, URLs disabled: {e}"))
            .ok()?;
        Some(Self { jobs, latest })
    }

    /// The page if the worker answers within `wait`; otherwise `None` now, and a
    /// `TitleChanged` from the worker once it knows.
    pub fn look(&self, hwnd: HWND, window: &WindowInfo, wait: Duration) -> Option<Page> {
        let seq = self.latest.fetch_add(1, Ordering::SeqCst) + 1;
        let (reply, answer) = mpsc::channel();
        let job = UrlJob {
            hwnd: hwnd.0 as isize,
            seq,
            window: window.clone(),
            reply,
        };
        self.jobs.send(job).ok()?;
        answer.recv_timeout(wait).ok().flatten()
        // On timeout `answer` is dropped here; the worker sees the closed
        // channel and emits the follow-up itself.
    }
}

fn url_worker(rx: Receiver<UrlJob>, out: Sender<Sensed>, epoch: Instant, latest: Arc<AtomicU64>) {
    // SAFETY: COM is initialized for this thread only; UIA objects never leave it.
    let uia = unsafe {
        CoInitializeEx(None, COINIT_APARTMENTTHREADED)
            .ok()
            .map_err(|e| tracing::info!("COM init failed, URLs disabled: {e}"))
            .ok()
            .and_then(|()| {
                CoCreateInstance::<_, IUIAutomation>(&CUIAutomation, None, CLSCTX_INPROC_SERVER)
                    .map_err(|e| tracing::info!("UI Automation unavailable, URLs disabled: {e}"))
                    .ok()
            })
    };
    let mut browsers: HashMap<isize, Browser> = HashMap::new();
    while let Ok(mut job) = rx.recv() {
        // Only the newest request matters; older ones are already answered with None.
        while let Ok(next) = rx.try_recv() {
            let _ = job.reply.send(None);
            job = next;
        }
        let t0 = Instant::now();
        let browser = browsers.entry(job.hwnd).or_default();
        let page = match &uia {
            Some(uia) => browser.look(uia, HWND(job.hwnd as *mut _)),
            None => Page {
                domain: None,
                private: false,
            },
        };
        let url_us = micros(t0);
        if let Err(mpsc::SendError(Some(page))) = job.reply.send(Some(page)) {
            // The hook gave up waiting and emitted without it: follow up, unless a
            // newer event or another window has taken over since.
            // SAFETY: no preconditions.
            let still_front = unsafe { GetForegroundWindow() }.0 as isize == job.hwnd;
            if still_front && latest.load(Ordering::SeqCst) == job.seq {
                let window = WindowInfo {
                    domain: page.domain,
                    private: page.private,
                    ..job.window
                };
                let _ = out.send(Sensed {
                    event: ActivityEvent {
                        at: epoch.elapsed().as_millis() as Millis,
                        kind: ActivityKind::TitleChanged { window },
                    },
                    timing: Timing {
                        url_us,
                        ..Timing::default()
                    },
                });
            }
        }
        browsers.retain(|k, _| {
            // Forget windows that no longer exist.
            // SAFETY: IsWindow accepts any handle value.
            unsafe { IsWindow(Some(HWND(*k as *mut _))) }.as_bool()
        });
    }
}

/// A browser window as far as foci has looked into it. Finding something in it is
/// slow, so what was found is kept.
#[derive(Default)]
struct Browser {
    bar: Option<IUIAutomationElement>,
    /// `None` until it can be told.
    private: Option<bool>,
    looks: u32,
}

impl Browser {
    /// Chrome's cousins that build their window differently never say; then it is not.
    const LOOKS: u32 = 3;

    fn look(&mut self, uia: &IUIAutomation, hwnd: HWND) -> Page {
        self.looks += 1;
        self.private = self.private.or_else(|| is_private(uia, hwnd));
        self.bar = self.bar.take().or_else(|| find_address_bar(uia, hwnd));
        let address = self.bar.as_ref().and_then(read_value);
        if address.is_none() {
            self.bar = None; // gone: the tab strip was rebuilt
        }
        Page {
            domain: address.and_then(|a| domain_of(&a)),
            private: self.private.unwrap_or(self.looks < Self::LOOKS),
        }
    }
}

/// Chrome, Edge and their kind say it to screen readers only: their root view is named
/// "New Tab - Google Chrome (Incognito)" while the window is "New Tab - Google Chrome".
/// Other browsers have no such view and say it in the title.
fn is_private(uia: &IUIAutomation, hwnd: HWND) -> Option<bool> {
    // SAFETY: COM calls on the STA thread that created `uia`.
    unsafe {
        let window = uia.ElementFromHandle(hwnd).ok()?;
        if !(window.CurrentClassName().ok()?.to_string()).starts_with("Chrome_WidgetWin") {
            return Some(false);
        }
        let class = VARIANT::from("BrowserRootView");
        let cond = uia.CreatePropertyCondition(UIA_ClassNamePropertyId, &class);
        let view = window.FindFirst(TreeScope_Children, &cond.ok()?).ok()?;
        let (title, name) = (window.CurrentName().ok()?, view.CurrentName().ok()?);
        Some(marked_private(&title.to_string(), &name.to_string()))
    }
}

/// The root view's name goes on in brackets after the browser's own name, in whatever
/// language. A profile can have brackets too, but follows a dash: "… - Work (Acme)".
fn marked_private(title: &str, name: &str) -> bool {
    let browser = |t: &str| {
        let t = t.replace('\u{200b}', "");
        t.rsplit(" - ")
            .next()
            .unwrap_or_default()
            .trim()
            .to_string()
    };
    name.trim_end()
        .strip_suffix(')')
        .and_then(|n| n.rsplit_once(" ("))
        .is_some_and(|(before, _)| browser(before) == browser(title))
}

fn find_address_bar(uia: &IUIAutomation, hwnd: HWND) -> Option<IUIAutomationElement> {
    // SAFETY: COM calls on the STA thread that created `uia`.
    unsafe {
        let root = uia.ElementFromHandle(hwnd).ok()?;
        let cond = uia
            .CreatePropertyCondition(
                UIA_ControlTypePropertyId,
                &VARIANT::from(UIA_EditControlTypeId.0),
            )
            .ok()?;
        root.FindFirst(TreeScope_Descendants, &cond).ok()
    }
}

fn read_value(element: &IUIAutomationElement) -> Option<String> {
    // SAFETY: COM calls on the owning STA thread.
    unsafe {
        let pattern = element.GetCurrentPattern(UIA_ValuePatternId).ok()?;
        let value: IUIAutomationValuePattern = pattern.cast().ok()?;
        Some(value.CurrentValue().ok()?.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::marked_private;

    #[test]
    fn a_private_window_is_told_by_what_follows_the_browsers_name() {
        // As read from Chrome and Edge.
        for (title, name) in [
            (
                "New Tab - Google Chrome",
                "New Tab - Google Chrome (Incognito)",
            ),
            (
                "Neuer Tab - Google Chrome",
                "Neuer Tab - Google Chrome (Inkognito)",
            ),
            (
                "New tab - [InPrivate] - Microsoft\u{200b} Edge",
                "New tab - Microsoft Edge (InPrivate)",
            ),
        ] {
            assert!(marked_private(title, name), "{name}");
        }
        for (title, name) in [
            ("New Tab - Google Chrome", "New Tab - Google Chrome"),
            (
                "Rust (language) - Google Chrome",
                "Rust (language) - Google Chrome",
            ),
            (
                "New Tab - Google Chrome",
                "New Tab - Google Chrome - Work (Acme)",
            ),
        ] {
            assert!(!marked_private(title, name), "{name}");
        }
    }
}
