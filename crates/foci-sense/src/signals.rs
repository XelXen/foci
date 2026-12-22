//! Signs that somebody is there although nothing is typed: a video that keeps the
//! screen on and makes a sound, or a call. Both are yes-or-no questions to Windows;
//! nothing is recorded, and no sound is listened to.

use windows::Win32::Foundation::HANDLE;
use windows::Win32::Media::Audio::Endpoints::IAudioMeterInformation;
use windows::Win32::Media::Audio::{IMMDeviceEnumerator, MMDeviceEnumerator, eConsole, eRender};
use windows::Win32::Storage::Packaging::Appx::GetPackageFamilyName;
use windows::Win32::System::Com::{CLSCTX_ALL, CoCreateInstance};
use windows::Win32::System::Power::{CallNtPowerInformation, SystemExecutionState};
use windows::core::PWSTR;

/// An app asked Windows to keep the screen on, as players and browsers do while a
/// video runs in sight.
pub fn screen_kept_on() -> bool {
    const DISPLAY_REQUIRED: u32 = 2;
    let mut state = 0u32;
    // SAFETY: the output buffer is a u32, as SystemExecutionState asks for.
    let status = unsafe {
        CallNtPowerInformation(
            SystemExecutionState,
            None,
            0,
            Some((&raw mut state).cast()),
            size_of::<u32>() as u32,
        )
    };
    status.is_ok() && state & DISPLAY_REQUIRED != 0
}

/// The loudness meter of the speakers.
pub struct Speakers(IMMDeviceEnumerator);

impl Speakers {
    /// COM must be initialized on this thread.
    pub fn new() -> Option<Self> {
        // SAFETY: plain COM activation on the calling thread.
        unsafe { CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL) }
            .map_err(|e| tracing::info!("no sound meter, videos do not count as presence: {e}"))
            .ok()
            .map(Self)
    }

    /// Something can be heard right now.
    pub fn playing(&self) -> bool {
        // SAFETY: COM calls on the thread that made the enumerator.
        let peak = unsafe {
            // Asked for each time: headphones come and go.
            self.0
                .GetDefaultAudioEndpoint(eRender, eConsole)
                .and_then(|d| d.Activate::<IAudioMeterInformation>(CLSCTX_ALL, None))
                .and_then(|m| m.GetPeakValue())
        };
        peak.is_ok_and(|p| p > 0.0005)
    }
}

/// Apps that use the microphone right now, as Windows shows them in its privacy
/// settings: a package family, or an exe name for ordinary programs.
pub fn microphone_users() -> Vec<String> {
    const STORE: &str = r"Software\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\microphone";
    let users = |path: &str| -> Vec<String> {
        let Ok(store) = windows_registry::CURRENT_USER.open(path) else {
            return Vec::new();
        };
        let Ok(names) = store.keys() else {
            return Vec::new();
        };
        let in_use = |name: &String| {
            let app = store.open(name);
            app.and_then(|k| k.get_u64("LastUsedTimeStop")) == Ok(0)
        };
        names.filter(in_use).collect()
    };
    let programs = users(&format!(r"{STORE}\NonPackaged"));
    let exe = |path: String| path.rsplit('#').next().map(str::to_ascii_lowercase);
    let packaged = users(STORE).into_iter().map(|n| n.to_ascii_lowercase());
    packaged
        .chain(programs.into_iter().filter_map(exe))
        .collect()
}

/// Is this program on the list of games that Windows keeps for Game Bar?
pub fn listed_as_game(path: &str) -> bool {
    let list = windows_registry::CURRENT_USER.open(r"System\GameConfigStore\Children");
    let Ok(list) = list else { return false };
    let Ok(games) = list.keys() else { return false };
    let program = |game| list.open(game)?.get_string("MatchedExeFullPath");
    games
        .filter_map(|g| program(g).ok())
        .any(|p| p.eq_ignore_ascii_case(path))
}

/// The package family of a process, lowercased, if it came from the Store.
pub fn package_family(process: HANDLE) -> Option<String> {
    let mut buf = [0u16; 128];
    let mut len = buf.len() as u32;
    // SAFETY: the buffer and its length belong together.
    let status = unsafe { GetPackageFamilyName(process, &mut len, Some(PWSTR(buf.as_mut_ptr()))) };
    let name = buf.get(..(len as usize).saturating_sub(1))?;
    status
        .is_ok()
        .then(|| String::from_utf16_lossy(name).to_ascii_lowercase())
}
