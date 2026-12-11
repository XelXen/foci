//! foci-shell: the OS shell around foci's windows: shaping (glass), edge push,
//! notification-state awareness. Pure algorithms live in plain modules; Win32
//! glue lives in `win` and is a thin layer over them.

pub mod edge_push;
pub mod ink;
#[cfg(windows)]
pub mod win;
#[cfg(windows)]
pub mod win_input;
