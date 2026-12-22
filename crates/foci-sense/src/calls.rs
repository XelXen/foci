//! Is a call going on? The microphone says so, when an app that people call each
//! other with uses it, or one that used it while it was in front. Pure: the sensor
//! says who uses the microphone.

#[derive(Debug, Default)]
pub struct Calls {
    /// Exe names and package families using the microphone, at the last look.
    users: Vec<String>,
    /// The app in front, by both of its names.
    front: Vec<String>,
    /// It used the microphone while it was in front, so it is in a call.
    caller: Option<String>,
}

impl Calls {
    /// Another app came to the front.
    pub fn face(&mut self, names: Vec<String>) {
        self.front = names;
    }

    /// The app in front uses the microphone.
    pub fn in_front(&self) -> bool {
        self.front.iter().any(|f| self.users.contains(f))
    }

    pub fn look(&mut self, users: Vec<String>) {
        self.users = users;
        if let Some(f) = self.front.iter().find(|f| self.users.contains(f)) {
            self.caller = Some(f.clone());
        }
        self.caller.take_if(|c| !self.users.contains(c));
    }

    /// A call goes on, in front or behind other windows.
    pub fn on(&self, call_apps: &[String]) -> bool {
        let known = |user: &String| {
            let exe = user.trim_end_matches(".exe");
            call_apps.iter().any(|a| match a.strip_suffix('*') {
                Some(start) => exe.starts_with(start),
                // "msteams_8wekyb3d8bbwe" is the package of "msteams".
                None => exe == a || user.split('_').next() == Some(a),
            })
        };
        self.caller.is_some() || self.users.iter().any(known)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn names(n: &[&str]) -> Vec<String> {
        n.iter().map(|n| (*n).to_string()).collect()
    }

    #[test]
    fn a_call_app_with_the_microphone_is_a_call_even_behind_other_windows() {
        let apps = names(&["zoom", "webex*", "msteams"]);
        let mut c = Calls::default();
        c.face(names(&["code.exe"]));
        for user in ["zoom.exe", "webexhost.exe", "msteams_8wekyb3d8bbwe"] {
            c.look(names(&[user]));
            assert!(c.on(&apps), "{user}");
            assert!(!c.in_front(), "{user}");
        }
        // A voice changer or a dictation tool that listens all day is not one.
        c.look(names(&["krisp.exe"]));
        assert!(!c.on(&apps));
    }

    #[test]
    fn a_browser_that_used_the_microphone_in_front_stays_in_the_call() {
        let mut c = Calls::default();
        c.face(names(&["chrome.exe"]));
        c.look(names(&["chrome.exe"]));
        assert!(c.in_front() && c.on(&[]));
        // Taking notes meanwhile; the call goes on behind them.
        c.face(names(&["notepad.exe"]));
        c.look(names(&["chrome.exe"]));
        assert!(!c.in_front() && c.on(&[]));
        c.look(Vec::new());
        assert!(!c.on(&[]));
    }
}
