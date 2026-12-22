//! Windows sensor: event-driven foreground and title tracking via WinEvent hooks,
//! process names via `QueryFullProcessImageNameW`, browser domains via UI Automation.
//! Whether somebody is there is sampled on a timer (`presence`, `signals`).
//!
//! Hooks run on one dedicated STA thread with its own message loop, because
//! out-of-context WinEvent hooks are delivered to the installing thread's queue.
//! Browser addresses are read on another thread (`address_bar`): the hook waits at
//! most `url_wait_ms` for one, and a slower answer follows as an event of its own.

use crate::address_bar::UrlWorker;
use crate::calls::Calls;
use crate::games::Games;
use crate::presence::{Presence, PresenceConfig, Sample};
use crate::signals::{self, Speakers};
use crate::{Sensed, Sensor, Timing, is_browser};
use foci_core::{ActivityEvent, ActivityKind, Millis, WindowInfo};
use std::cell::RefCell;
use std::sync::mpsc::{self, Receiver, Sender};
use std::time::{Duration, Instant};
use windows::Win32::Foundation::{CloseHandle, HWND};
use windows::Win32::System::Com::{COINIT_APARTMENTTHREADED, CoInitializeEx};
use windows::Win32::System::SystemInformation::GetTickCount;
use windows::Win32::System::Threading::{
    OpenProcess, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION, QueryFullProcessImageNameW,
};
use windows::Win32::UI::Accessibility::{HWINEVENTHOOK, SetWinEventHook, UnhookWinEvent};
use windows::Win32::UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO};
use windows::Win32::UI::WindowsAndMessaging::{
    CHILDID_SELF, DispatchMessageW, EVENT_OBJECT_NAMECHANGE, EVENT_SYSTEM_FOREGROUND,
    GetForegroundWindow, GetMessageW, GetWindowTextW, GetWindowThreadProcessId, KillTimer, MSG,
    OBJID_WINDOW, PostQuitMessage, SetTimer, WINEVENT_OUTOFCONTEXT, WINEVENT_SKIPOWNPROCESS,
    WM_TIMER,
};
use windows::core::PWSTR;

#[derive(Debug, Clone)]
pub struct WindowsSensorConfig {
    pub presence: PresenceConfig,
    /// How often presence is sampled.
    pub sample_ms: u32,
    /// Apps people call each other with ("zoom", "webex*"). They, and any app that
    /// used the microphone while in front, count as a call.
    pub call_apps: Vec<String>,
    /// Folders that shops install games in ("steamapps/common").
    pub game_folders: Vec<String>,
    /// Read browser URLs via UI Automation (domain only is kept).
    pub read_urls: bool,
    /// How long a hook waits for the URL worker before emitting without a domain.
    pub url_wait_ms: u32,
}

impl Default for WindowsSensorConfig {
    fn default() -> Self {
        Self {
            presence: PresenceConfig::default(),
            sample_ms: 5_000,
            call_apps: Vec::new(),
            game_folders: Vec::new(),
            read_urls: true,
            url_wait_ms: 40,
        }
    }
}

#[derive(Debug, Default, Clone)]
pub struct WindowsSensor {
    pub config: WindowsSensorConfig,
}

impl Sensor for WindowsSensor {
    fn subscribe(&self) -> Receiver<Sensed> {
        let (tx, rx) = mpsc::channel();
        let config = self.config.clone();
        std::thread::Builder::new()
            .name("foci-sense".into())
            .spawn(move || run(config, tx))
            .map_err(|e| tracing::error!("failed to spawn sensor thread: {e}"))
            .ok();
        rx
    }
}

struct Ctx {
    tx: Sender<Sensed>,
    config: WindowsSensorConfig,
    epoch: Instant,
    urls: Option<UrlWorker>,
    last: Option<(isize, WindowInfo)>,
    presence: Presence,
    speakers: Option<Speakers>,
    calls: Calls,
    games: Games,
}

thread_local! {
    static CTX: RefCell<Option<Ctx>> = const { RefCell::new(None) };
}

fn run(config: WindowsSensorConfig, tx: Sender<Sensed>) {
    let epoch = Instant::now();
    let urls = config
        .read_urls
        .then(|| UrlWorker::spawn(tx.clone(), epoch))
        .flatten();
    let sample_ms = config.sample_ms;
    // SAFETY: COM is initialized for this thread, which has a message loop.
    let com = unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED) }.is_ok();
    CTX.with(|c| {
        *c.borrow_mut() = Some(Ctx {
            presence: Presence::new(config.presence, 0),
            speakers: com.then(Speakers::new).flatten(),
            calls: Calls::default(),
            games: Games::new(&config.game_folders),
            tx,
            config,
            epoch,
            urls,
            last: None,
        })
    });
    // SAFETY: plain Win32 calls on a thread we own; hooks and timer are released below.
    unsafe {
        let flags = WINEVENT_OUTOFCONTEXT | WINEVENT_SKIPOWNPROCESS;
        let fg = SetWinEventHook(
            EVENT_SYSTEM_FOREGROUND,
            EVENT_SYSTEM_FOREGROUND,
            None,
            Some(on_event),
            0,
            0,
            flags,
        );
        let name = SetWinEventHook(
            EVENT_OBJECT_NAMECHANGE,
            EVENT_OBJECT_NAMECHANGE,
            None,
            Some(on_event),
            0,
            0,
            flags,
        );
        let timer = SetTimer(None, 0, sample_ms, None);

        // Report the window that is already in front.
        emit_window(GetForegroundWindow(), true, 0);

        let mut msg = MSG::default();
        while GetMessageW(&mut msg, None, 0, 0).as_bool() {
            if msg.message == WM_TIMER {
                sample();
            }
            DispatchMessageW(&msg);
        }

        let _ = KillTimer(None, timer);
        let _ = UnhookWinEvent(fg);
        let _ = UnhookWinEvent(name);
        CTX.with(|c| c.borrow_mut().take());
    }
}

unsafe extern "system" fn on_event(
    _hook: HWINEVENTHOOK,
    event: u32,
    hwnd: HWND,
    id_object: i32,
    id_child: i32,
    _thread: u32,
    event_ms: u32,
) {
    if hwnd.is_invalid() || id_object != OBJID_WINDOW.0 || id_child != CHILDID_SELF as i32 {
        return;
    }
    // SAFETY: GetTickCount/GetForegroundWindow have no preconditions.
    let latency = unsafe { GetTickCount() }.wrapping_sub(event_ms);
    if event == EVENT_SYSTEM_FOREGROUND {
        emit_window(hwnd, true, latency);
    } else if event == EVENT_OBJECT_NAMECHANGE && unsafe { GetForegroundWindow() } == hwnd {
        emit_window(hwnd, false, latency);
    }
}

fn emit_window(hwnd: HWND, foreground: bool, hook_latency_ms: u32) {
    if hwnd.is_invalid() {
        return;
    }
    CTX.with(|c| {
        let mut guard = c.borrow_mut();
        let Some(ctx) = guard.as_mut() else { return };
        let t0 = Instant::now();
        let program = Program::of(hwnd).unwrap_or_default();
        let app = program.exe();
        let browser = is_browser(&app);
        let names = [Some(app.clone()), program.package];
        ctx.calls.face(names.into_iter().flatten().collect());
        let path = if browser { String::new() } else { program.path };
        ctx.games.face(path, signals::listed_as_game);
        let mut window = WindowInfo {
            app,
            title: window_title(hwnd),
            on_call: ctx.calls.in_front(),
            game: ctx.games.in_front(),
            ..WindowInfo::default()
        };
        let resolve_us = micros(t0);

        let t1 = Instant::now();
        if let Some(u) = ctx.urls.as_ref().filter(|_| browser) {
            let wait = Duration::from_millis(u64::from(ctx.config.url_wait_ms));
            match u.look(hwnd, &window, wait) {
                Some(page) => (window.domain, window.private) = (page.domain, page.private),
                // Private until the answer comes.
                None => window.private = true,
            }
        }
        let url_us = if browser { micros(t1) } else { 0 };

        let key = hwnd.0 as isize;
        if !foreground
            && ctx
                .last
                .as_ref()
                .is_some_and(|(k, w)| *k == key && *w == window)
        {
            return; // Name change that didn't change anything we report.
        }
        ctx.last = Some((key, window.clone()));
        let kind = if foreground {
            ActivityKind::Foreground { window }
        } else {
            ActivityKind::TitleChanged { window }
        };
        send(
            ctx,
            kind,
            Timing {
                hook_latency_ms,
                resolve_us,
                url_us,
            },
        );
    });
}

/// Is somebody there, and did a call begin or end in the window in front, or did it
/// turn out to be a game?
fn sample() {
    let changed_in = CTX.with(|c| {
        let mut guard = c.borrow_mut();
        let ctx = guard.as_mut()?;
        let mut lii = LASTINPUTINFO {
            cbSize: size_of::<LASTINPUTINFO>() as u32,
            dwTime: 0,
        };
        // SAFETY: lii is a correctly sized out-parameter.
        if !unsafe { GetLastInputInfo(&mut lii) }.as_bool() {
            return None;
        }
        let since_input = unsafe { GetTickCount() }.wrapping_sub(lii.dwTime);
        ctx.calls.look(signals::microphone_users());
        ctx.games.look(signals::listed_as_game);
        // The meter is only asked when it matters.
        let quiet_hands = since_input > ctx.config.sample_ms * 2;
        let s = Sample {
            since_input_ms: Millis::from(since_input),
            video: quiet_hands
                && signals::screen_kept_on()
                && ctx.speakers.as_ref().is_some_and(Speakers::playing),
            call: ctx.calls.on(&ctx.config.call_apps),
        };
        let now = ctx.epoch.elapsed().as_millis() as Millis;
        if let Some(kind) = ctx.presence.sample(now, s) {
            send(ctx, kind, Timing::default());
        }
        let (reported, last) = ctx.last.as_ref()?;
        // SAFETY: no preconditions.
        let front = unsafe { GetForegroundWindow() };
        // Another one in front has an event on its way, or is foci's own panel.
        let changed = last.on_call != ctx.calls.in_front() || last.game != ctx.games.in_front();
        (changed && front.0 as isize == *reported).then_some(front)
    });
    if let Some(front) = changed_in {
        emit_window(front, false, 0);
    }
}

fn send(ctx: &Ctx, kind: ActivityKind, timing: Timing) {
    let at: Millis = ctx.epoch.elapsed().as_millis() as Millis;
    if ctx
        .tx
        .send(Sensed {
            event: ActivityEvent { at, kind },
            timing,
        })
        .is_err()
    {
        // Receiver dropped: stop the loop.
        unsafe { PostQuitMessage(0) };
    }
}

/// The program behind a window.
#[derive(Default)]
struct Program {
    path: String,
    /// If it came from the Store.
    package: Option<String>,
}

impl Program {
    fn of(hwnd: HWND) -> Option<Self> {
        let mut pid = 0u32;
        // SAFETY: valid out-pointer; the process handle is closed before returning.
        unsafe {
            GetWindowThreadProcessId(hwnd, Some(&mut pid));
            let h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
            let mut buf = [0u16; 1024];
            let mut len = buf.len() as u32;
            let name = PWSTR(buf.as_mut_ptr());
            let ok = QueryFullProcessImageNameW(h, PROCESS_NAME_WIN32, name, &mut len);
            let package = signals::package_family(h);
            let _ = CloseHandle(h);
            ok.ok()?;
            let path = String::from_utf16_lossy(&buf[..len as usize]);
            Some(Self { path, package })
        }
    }

    fn exe(&self) -> String {
        let exe = self.path.rsplit(['\\', '/']).next();
        exe.unwrap_or_default().to_ascii_lowercase()
    }
}

fn window_title(hwnd: HWND) -> String {
    let mut buf = [0u16; 512];
    // SAFETY: buffer is valid for its length.
    let n = unsafe { GetWindowTextW(hwnd, &mut buf) };
    String::from_utf16_lossy(&buf[..n.max(0) as usize])
}

pub(crate) fn micros(since: Instant) -> u32 {
    since.elapsed().as_micros().min(u32::MAX as u128) as u32
}
