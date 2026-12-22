use super::*;
use crate::runtime::Outcome;
use crate::testing::{MIN, app, incognito, rt, web};
use chrono::{Days, Local, NaiveDate, TimeZone};
use foci_core::{ActivityKind, Observed};

fn all(r: &Runtime) -> Vec<SessionRow> {
    r.store
        .sessions_between("0000", "9999")
        .unwrap_or_else(|e| panic!("{e}"))
}

fn at_work(goal: &str) -> Runtime {
    let mut r = rt();
    r.on_activity(app("winword.exe", "report.docx - Word"));
    r.start_session(goal, Some(50), None);
    r
}

#[test]
fn ending_a_session_files_it_and_keeps_a_recap() {
    let mut r = at_work("write the report");
    r.run(20 * MIN);
    r.on_activity(web("youtube.com", "Funny cats - YouTube"));
    r.run(3 * MIN);
    let f = r.end_session().unwrap_or_else(|| panic!("no session"));
    assert!(f.hatch.is_some(), "twenty minutes are enough for an egg");
    let rows = all(&r);
    let row = &rows[0];
    assert_eq!(row.focused_ms / MIN as i64, 20);
    assert!((2..=3).contains(&(row.drift_ms as u64 / MIN)));
    assert_eq!(row.trace.len(), 46);
    assert_eq!(f.recap.id, Some(row.id as f64));
    assert_eq!(f.recap.pulls[0].name, "YouTube");
    assert!(f.recap.deep_ms > 0.0 && !f.recap.depth.is_empty());
    assert_eq!(r.state().recap, Some(f.recap));
    r.dismiss_recap();
    assert!(r.state().recap.is_none());
    assert_eq!(r.state().recent_goals, ["write the report"]);
}

#[test]
fn a_session_starts_green_whatever_came_before() {
    let mut r = rt();
    r.on_activity(web("reddit.com", "r/funny - Reddit"));
    r.run(5 * MIN);
    assert_eq!(r.glow().d, 0.0, "nothing to drift from yet");
    r.start_session("write the report", Some(25), None);
    r.run(14_000);
    assert_eq!(r.glow().d, 0.0, "the first seconds are free, as always");
    r.run(MIN);
    assert!(r.glow().d > 0.3);
}

#[test]
fn a_slip_of_the_finger_is_not_a_session() {
    let mut r = at_work("write");
    r.run(20_000);
    let f = r.end_session().unwrap_or_else(|| panic!("no session"));
    assert!(f.recap.id.is_none() && all(&r).is_empty());
    assert!(r.state().recap.is_none(), "nothing to look back on");
}

#[test]
fn starting_over_files_the_session_that_was_running() {
    let mut r = at_work("write the report");
    r.run(5 * MIN);
    let before = r.start_session("answer email", Some(25), None);
    assert_eq!(
        before.map(|f| f.recap.intent),
        Some("write the report".into())
    );
    assert_eq!(all(&r).len(), 1);
    assert_eq!(r.minutes(), (0, 0, 0));
}

#[test]
fn the_length_you_chose_is_offered_again() {
    let mut r = at_work("write");
    r.start_session("write", Some(35), None);
    assert_eq!(r.state().work_minutes, 35);
    r.start_session("write", None, None);
    let planned = r.state().session.map(|s| s.block.planned_ms);
    assert_eq!(planned, Some(35.0 * MIN as f64));
    assert_eq!(r.restart_after(MIN).state().work_minutes, 35);
}

#[test]
fn a_running_session_goes_on_after_a_restart() {
    let mut r = at_work("write the report");
    r.run(10 * MIN);
    r.start_break(Some(5));
    r.run(5 * MIN + 2_000);
    r.run(4 * MIN);
    let (done, trace) = (r.minutes(), r.tracker.trace().len());
    let mut r = r.restart_after(6 * MIN);
    assert_eq!(r.classifier.goal().text(), "write the report");
    assert_eq!(r.minutes().0, done.0, "nothing lost");
    assert_eq!(r.minutes().2, 6, "foci was gone for six minutes");
    r.on_activity(app("winword.exe", "report.docx - Word"));
    r.run(10 * MIN);
    assert_eq!(r.minutes().0, done.0 + 10);
    assert!(r.tracker.trace().len() >= trace + 30);
    let f = r.end_session().unwrap_or_else(|| panic!("no session"));
    assert_eq!((all(&r).len(), f.recap.id.is_some()), (1, true));
}

#[test]
fn a_session_left_behind_is_filed_as_it_was() {
    let mut r = at_work("write the report");
    r.run(20 * MIN);
    let left_at = r.unix_now();
    let r = r.restart_after(5 * 60 * MIN);
    assert!(r.tracker.session().is_none());
    let rows = all(&r);
    assert_eq!((rows.len(), rows[0].focused_ms / MIN as i64), (1, 20));
    assert!((left_at - rows[0].ended_at).abs() < 20_000);
    let founders = r.deep_view().tank.iter().filter(|c| c.founder).count();
    assert_eq!(founders, 1, "its egg hatched");
    // Only once.
    let r = r.restart_after(MIN);
    assert_eq!(all(&r).len(), 1);
}

#[test]
fn away_for_an_hour_ends_the_session_where_you_left_it() {
    let mut r = at_work("write the report");
    r.run(20 * MIN);
    let left_at = r.unix_now();
    r.on_activity(ActivityKind::IdleStart { for_ms: 0 });
    let out = r.run(61 * MIN);
    let ended = out.iter().find_map(|o| match o {
        Outcome::Ended(f) => Some(f),
        _ => None,
    });
    let f = ended.unwrap_or_else(|| panic!("still running"));
    assert!((f.recap.ended_at - left_at as f64).abs() < 5_000.0);
    assert!(f.recap.away_ms < 5_000.0, "{}", f.recap.away_ms);
    assert!(f.hatch.is_some());
    let row = &all(&r)[0];
    assert!(!row.trace.ends_with('a') && row.trace.len() <= 41);
    // Back at the desk you are told once.
    r.on_activity(ActivityKind::IdleEnd);
    let told = |out: Vec<Outcome>| matches!(out[..], [Outcome::EndedMeanwhile { .. }]);
    assert!(told(r.tick()) && r.tick().is_empty());
    // The same when the PC slept through it.
    let mut r = at_work("write the report");
    r.run(20 * MIN);
    let out = r.sleep(3 * 60 * MIN);
    assert!(matches!(&out[..], [.., Outcome::Ended(_)]), "{out:?}");
    assert_eq!(all(&r)[0].focused_ms / MIN as i64, 20);
    r.on_activity(app("lockapp.exe", "Windows Default Lock Screen"));
    assert!(r.tick().is_empty(), "nobody sees it on the lock screen");
    r.on_activity(app("winword.exe", "report.docx - Word"));
    assert!(told(r.tick()));
}

#[test]
fn a_long_enough_block_hatches_when_a_break_cuts_it_short() {
    let mut r = at_work("write");
    r.run(5 * MIN);
    assert!(r.start_break(None).is_none(), "too short for an egg");
    r.resume_work(Some(50));
    r.run(20 * MIN);
    assert!(r.start_break(None).is_some());
    assert!(r.start_break(None).is_none(), "a break never hatches");
}

#[test]
fn a_block_that_ends_hatches_once() {
    let mut r = at_work("write");
    r.start_session("write", Some(16), None);
    let out = r.run(37 * MIN);
    let hatched = |out: &[Outcome]| {
        let hatches = out.iter().filter(|o| matches!(o, Outcome::Hatched(_)));
        hatches.count()
    };
    assert_eq!(hatched(&out), 1);
    assert!(r.state().session.is_some_and(|s| s.break_offered));
    assert!(r.start_break(None).is_none(), "it has hatched already");
}

#[test]
fn more_time_moves_the_end_of_the_block() {
    let mut r = at_work("write");
    let left = |r: &Runtime| {
        let block = r.tracker.session().map(|s| s.block.ends_at());
        (block.unwrap_or(0) - r.clock.now() + MIN / 2) / MIN
    };
    r.run(10 * MIN);
    r.extend(10);
    assert_eq!(left(&r), 50);
    r.extend(-45);
    assert_eq!(left(&r), 5);
}

#[test]
fn time_is_filed_by_place_and_private_ones_have_no_name() {
    let mut r = at_work("write the report");
    r.run(6 * MIN);
    r.on_activity(web("reddit.com", "front page"));
    r.run(3 * MIN);
    r.on_activity(web("tinder.com", "Tinder"));
    r.run(3 * MIN);
    let f = r.end_session().unwrap_or_else(|| panic!("no session"));
    let rows = r.store.places_between("0000", "9999");
    let rows = rows.unwrap_or_else(|e| panic!("{e}"));
    let names: Vec<&str> = rows.iter().map(|p| p.place.as_str()).collect();
    assert_eq!(names.len(), 3);
    assert!(
        names.contains(&"reddit.com") && names.contains(&""),
        "{names:?}"
    );
    assert!(
        !format!("{:?}", f.recap.pulls)
            .to_lowercase()
            .contains("tinder")
    );
    let dump = r.store.export_json().unwrap_or_default().to_string();
    assert!(!dump.to_lowercase().contains("tinder"));
}

#[test]
fn a_private_window_leaves_no_name_behind() {
    let mut r = at_work("write the report");
    r.ai_ready = true;
    r.run(2 * MIN);
    r.on_activity(incognito("webmd.com", "Symptoms - WebMD - Google Chrome"));
    assert!(r.take_judge_request().is_none(), "never sent anywhere");
    let a = r.state().activity.unwrap_or_else(|| panic!("no activity"));
    assert_eq!((a.place.as_str(), a.title.as_str()), ("Private window", ""));
    assert!(a.place_key.is_none() && !a.checking);
    // What you say about it counts, and is not written down either.
    assert!(r.correct(Observed::OffTask).is_none());
    let label = |r: &Runtime| r.state().activity.map(|a| a.label);
    assert_eq!(label(&r), Some(Observed::OffTask));
    r.run(3 * MIN);
    let on_disk = |r: &Runtime| r.store.export_json().unwrap_or_default().to_string();
    let written = on_disk(&r); // also what a crash would leave
    assert!(written.contains("write the report"));
    let f = r.end_session().unwrap_or_else(|| panic!("no session"));
    assert_eq!(f.recap.pulls.len(), 1, "but the time is");
    for text in [written, on_disk(&r), format!("{:?}", f.recap)] {
        assert!(!text.to_lowercase().contains("webmd"), "{text}");
        assert!(!text.contains("Symptoms"), "{text}");
    }
}

#[test]
fn a_session_past_midnight_is_filed_one_part_per_day() {
    let ymd = |d: NaiveDate| d.format("%Y-%m-%d").to_string();
    let mut r = rt();
    // Two minutes before the midnight that starts the day after tomorrow.
    let today = NaiveDate::parse_from_str(&r.today(), "%Y-%m-%d").unwrap_or_else(|e| panic!("{e}"));
    let (day1, day2) = (today + Days::new(1), today + Days::new(2));
    let Some(midnight) = day2
        .and_hms_opt(0, 0, 0)
        .and_then(|t| Local.from_local_datetime(&t).earliest())
    else {
        return; // This time zone skips that midnight.
    };
    r.clock.skipped += (midnight.timestamp_millis() - 120_000 - r.unix_now()) as u64;
    r.on_activity(app("winword.exe", "report.docx - Word"));
    r.start_session("night shift", Some(50), None);
    r.run(4 * MIN);
    // While it runs, today already counts only what came after midnight.
    let live = r.state().today.focused_ms;
    assert!((110_000.0..=130_000.0).contains(&live), "{live}");

    let f = r.end_session().unwrap_or_else(|| panic!("no session"));
    assert!(
        f.recap.focused_ms > 230_000.0,
        "the recap is about all of it"
    );
    let rows = all(&r);
    assert_eq!(rows.len(), 2);
    assert_eq!((&rows[0].day, &rows[1].day), (&ymd(day1), &ymd(day2)));
    for s in &rows {
        assert!((115_000..=125_000).contains(&s.focused_ms), "{s:?}");
        assert!((3..=5).contains(&s.trace.len()), "{s:?}");
    }
    // Each day keeps its share once the session has ended.
    assert_eq!(r.state().today.focused_ms as i64, rows[1].focused_ms);
    let d1 = r.store.days(&ymd(day1), &ymd(day1)).unwrap_or_default();
    assert_eq!(d1.first().map(|d| d.focused_ms), Some(rows[0].focused_ms));
}
