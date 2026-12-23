//! Is the program in front a game? foci cannot know them all by name, and from outside
//! an unknown game looks like an unknown tool. But Windows keeps a list of games, which
//! Game Bar fills as they start, and the shops install theirs in folders of their own.
//! Pure: the sensor says what is on Windows' list.

#[derive(Debug, Default)]
pub struct Games {
    /// Shops' folders as they stand in a path: `\steamapps\common\`.
    folders: Vec<String>,
    /// The program in front, by its path. No other is remembered.
    front: String,
    game: bool,
    /// How often to look again while it stays in front.
    looks: u8,
}

impl Games {
    /// A game gets on the list when it starts, which can be after its window comes to
    /// the front. With a look every 5 s this is a minute.
    const LOOKS: u8 = 12;

    pub fn new(folders: &[String]) -> Self {
        let in_path = |f: &String| format!(r"\{}\", f.replace('/', r"\").to_ascii_lowercase());
        Self {
            folders: folders.iter().map(in_path).collect(),
            ..Self::default()
        }
    }

    /// A window of this program is in front now. `listed`: is it on Windows' list?
    pub fn face(&mut self, path: String, listed: impl Fn(&str) -> bool) {
        if path == self.front {
            return; // Only its title changed.
        }
        let place = path.to_ascii_lowercase();
        let sold = self.folders.iter().any(|f| place.contains(f));
        self.game = sold || (!path.is_empty() && listed(&path));
        self.looks = if path.is_empty() { 0 } else { Self::LOOKS };
        self.front = path;
    }

    /// Time went by: it may be on the list now.
    pub fn look(&mut self, listed: impl Fn(&str) -> bool) {
        if !self.game && self.looks > 0 {
            self.looks -= 1;
            self.game = listed(&self.front);
        }
    }

    pub fn in_front(&self) -> bool {
        self.game
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::Cell;

    const TOOL: &str = r"C:\Program Files\Acme\acme.exe";
    const GAME: &str = r"D:\Games\Moonfall\moonfall.exe";

    fn games() -> Games {
        Games::new(&["steamapps/common".into(), "epic games".into()])
    }

    #[test]
    fn a_shops_folder_or_windows_list_tells_a_game() {
        let mut g = games();
        let mut is = |path: &str, listed: bool| {
            g.face(path.into(), |_| listed);
            g.in_front()
        };
        assert!(is(
            r"E:\SteamLibrary\steamapps\common\Moonfall\bin\moon.exe",
            false
        ));
        assert!(is(r"C:\Program Files\Epic Games\Moonfall\moon.exe", false));
        assert!(is(GAME, true));
        assert!(!is(TOOL, false));
        // A folder counts whole: this one only begins like a shop's.
        assert!(!is(r"C:\Work\Epic Games Research\notes.exe", false));
        assert!(
            !is("", true),
            "a browser, or a program Windows will not name"
        );
    }

    #[test]
    fn a_game_that_gets_on_the_list_late_is_still_seen() {
        let mut g = games();
        g.face(GAME.into(), |_| false);
        assert!(!g.in_front());
        g.look(|_| false);
        g.look(|path| path == GAME);
        assert!(g.in_front());
        g.face(GAME.into(), |_| panic!("only its title changed"));
        g.look(|_| panic!("already known"));
        assert!(g.in_front());
        g.face(TOOL.into(), |_| false);
        assert!(!g.in_front());
    }

    #[test]
    fn a_game_listed_after_that_minute_is_seen_when_it_comes_back() {
        let mut g = games();
        g.face(GAME.into(), |_| false);
        for _ in 0..50 {
            g.look(|_| false);
        }
        g.look(|_| true);
        assert!(!g.in_front(), "nobody asks any more");
        g.face(TOOL.into(), |path| path == GAME);
        g.face(GAME.into(), |path| path == GAME);
        assert!(g.in_front());
    }

    #[test]
    fn windows_is_asked_about_a_tool_for_a_minute_only() {
        let asked = Cell::new(0);
        let listed = |_: &str| {
            asked.set(asked.get() + 1);
            false
        };
        let mut g = games();
        for _ in 0..50 {
            g.face(TOOL.into(), listed);
            g.look(listed);
        }
        assert_eq!(asked.get(), 1 + i32::from(Games::LOOKS));
    }
}
