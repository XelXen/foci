use super::*;
use crate::testing::{MIN, app, incognito, rt, web};
use chrono::NaiveDate;
use foci_core::{ActivityClass, Why};

fn label(r: &Runtime) -> Observed {
    r.front
        .as_ref()
        .map_or(Observed::Unknown, |f| f.verdict.label)
}

fn checking(r: &Runtime) -> bool {
    r.state().activity.is_some_and(|a| a.checking)
}

#[test]
fn the_goal_decides_about_the_window_in_front() {
    let mut r = rt();
    r.on_activity(web("youtube.com", "Cell division explained - YouTube"));
    r.start_session("study for my biology exam", None, None);
    assert_eq!(r.tracker.engine().class(), ActivityClass::OnTask);
    // A lesson, but not for this goal: fine for four minutes.
    r.start_session("write the quarterly report", None, None);
    let a = r.state().activity.unwrap_or_else(|| panic!("no activity"));
    assert_eq!((a.place.as_str(), a.why), ("YouTube", Why::Beside));
    assert_eq!(a.free_ms, Some(4.0 * MIN as f64));
    r.run(5 * MIN);
    assert_eq!(r.tracker.engine().class(), ActivityClass::OffTask);
}

#[test]
fn after_a_break_the_window_in_front_is_judged_again() {
    let mut r = rt();
    r.start_session("write the report", Some(25), None);
    r.on_activity(app("winword.exe", "report.docx - Word"));
    r.start_break(Some(5));
    r.on_activity(web("youtube.com", "Funny cats - YouTube"));
    r.run(MIN);
    assert_eq!(r.tracker.engine().class(), ActivityClass::Break);
    r.resume_work(None);
    assert_eq!(r.tracker.engine().class(), ActivityClass::OffTask);
    // The same when the break runs out by itself.
    r.start_break(Some(1));
    let out = r.run(MIN + 1_000);
    assert!(out.contains(&Outcome::Core(CoreEvent::BreakEnded)));
    assert_eq!(r.tracker.engine().class(), ActivityClass::OffTask);
}

#[test]
fn sleep_is_time_away_and_can_be_claimed() {
    let mut r = rt();
    r.on_activity(app("winword.exe", "report.docx - Word"));
    r.start_session("write the report", Some(50), None);
    r.run(10 * MIN);
    r.sleep(30 * MIN);
    assert_eq!(r.minutes(), (10, 0, 30));
    let s = r.state().session.unwrap_or_else(|| panic!("no session"));
    assert_eq!(s.was_away_ms.map(|ms| (ms / 60_000.0).round()), Some(30.0));
    assert!(s.away_since.is_none() && s.block.paused_ms > 0.0);
    r.answer_away(true);
    assert_eq!(r.minutes(), (40, 0, 0));
    assert!(r.state().session.is_some_and(|s| s.was_away_ms.is_none()));
    r.answer_away(true);
    assert_eq!(r.minutes(), (40, 0, 0), "asked and answered once");
}

#[test]
fn nobody_there_stays_nobody_whatever_pops_up() {
    let mut r = rt();
    r.on_activity(app("winword.exe", "report.docx - Word"));
    r.start_session("write the report", Some(50), None);
    r.run(10 * MIN);
    r.on_activity(ActivityKind::IdleStart { for_ms: 4 * MIN });
    assert_eq!(r.minutes(), (6, 0, 4), "the last minutes were empty too");
    r.on_activity(web("youtube.com", "Up next - YouTube"));
    r.run(5 * MIN);
    assert_eq!(r.phase(), Phase::Away);
    assert_eq!(r.minutes(), (6, 0, 9));
    let s = r.state().session.unwrap_or_else(|| panic!("no session"));
    let ends = s.block.started_at + s.block.planned_ms + s.block.paused_ms;
    let left = ends - s.away_since.unwrap_or(0.0);
    assert_eq!((left / 60_000.0).round(), 44.0, "the clock stands still");
    r.on_activity(ActivityKind::IdleEnd);
    assert_eq!(r.tracker.engine().class(), ActivityClass::OffTask);
    let out = r.tick();
    assert!(
        matches!(out[..], [Outcome::CameBack { away_ms }] if (away_ms + 500) / MIN == 9),
        "{out:?}"
    );
}

#[test]
fn a_feed_left_open_is_nobodys_drift() {
    let mut r = rt();
    r.on_activity(app("winword.exe", "report.docx - Word"));
    r.start_session("write the report", Some(50), None);
    r.run(20 * MIN);
    r.on_activity(web("reddit.com", "front page"));
    r.run(4 * MIN);
    assert_eq!(r.minutes(), (20, 4, 0));
    r.on_activity(ActivityKind::IdleStart { for_ms: 4 * MIN });
    assert_eq!(r.minutes(), (20, 0, 4));
    assert!(r.pulls().is_empty(), "{:?}", r.pulls());
    assert_eq!(r.glow().d, 0.0);
}

/// A block of 25 minutes that is done, with a break on offer.
fn finished_block() -> Runtime {
    let mut r = rt();
    r.save_settings(Settings {
        flow: false,
        break_minutes: 10,
        ..Settings::default()
    });
    r.on_activity(app("winword.exe", "report.docx - Word"));
    r.start_session("write the report", Some(25), None);
    r.run(25 * MIN + 2_000);
    assert!(r.tracker.break_offered());
    r
}

#[test]
fn walking_away_from_a_finished_block_is_the_break() {
    let mut r = finished_block();
    r.run(5 * MIN);
    r.on_activity(ActivityKind::IdleStart { for_ms: 4 * MIN });
    assert_eq!(r.phase(), Phase::Break);
    r.run(MIN);
    assert_eq!(r.store.counter(&r.today(), "breaks").ok(), Some(1));
    // Back before it is over, you are told what is going on, once.
    r.on_activity(ActivityKind::IdleEnd);
    let out = r.tick();
    assert!(
        matches!(out[..], [Outcome::BackOnBreak { left_ms }] if (left_ms + 500) / MIN == 5),
        "{out:?}"
    );
    r.on_activity(ActivityKind::IdleStart { for_ms: 0 });
    r.on_activity(ActivityKind::IdleEnd);
    assert!(r.tick().is_empty());
    // Back to work with one tap, and nothing is asked.
    r.resume_work(None);
    assert_eq!((r.phase(), r.was_away), (Phase::Focus, None));
    assert_eq!(r.minutes(), (26, 0, 0));
}

/// Minutes left of the running block.
fn left(r: &Runtime) -> f64 {
    let b = r
        .state()
        .session
        .unwrap_or_else(|| panic!("no session"))
        .block;
    (b.started_at + b.planned_ms + b.paused_ms - r.clock.now() as f64) / MIN as f64
}

#[test]
fn a_break_that_runs_over_is_no_question_either() {
    let mut r = finished_block();
    r.on_activity(app("lockapp.exe", "Windows Default Lock Screen"));
    let out = r.run(25 * MIN);
    let (taken, ended) = (CoreEvent::BreakTaken, CoreEvent::BreakEnded);
    assert_eq!(
        out,
        [Outcome::Core(taken.clone()), Outcome::Core(ended.clone())]
    );
    assert_eq!(r.phase(), Phase::Away);
    r.on_activity(app("winword.exe", "report.docx - Word"));
    assert_eq!(r.tick(), [Outcome::BackLate]);
    assert!(r.state().session.is_some_and(|s| s.was_away_ms.is_none()));
    assert!((left(&r) - 25.0).abs() < 0.1, "it waited: {}", left(&r));

    // The same when the PC slept: it says so once, when it wakes.
    let mut r = finished_block();
    let mut out = r.sleep(25 * MIN);
    out.extend(r.run(3_000));
    assert_eq!(out, [Outcome::Core(taken), Outcome::Core(ended)]);
    assert_eq!((r.phase(), r.was_away), (Phase::Focus, None));
    assert!((left(&r) - 25.0).abs() < 0.1, "{}", left(&r));
}

#[test]
fn pressing_a_button_is_a_sign_of_life() {
    let mut r = finished_block();
    r.on_activity(ActivityKind::IdleStart { for_ms: 0 });
    r.run(20 * MIN);
    // They press "Start" before the sensor has seen them.
    r.resume_work(None);
    assert_eq!(r.phase(), Phase::Focus);
    assert!(r.tick().is_empty(), "no news that is out of date");
    r.start_break(Some(5));
    r.run(4 * MIN);
    assert_eq!(r.phase(), Phase::Break);
}

#[test]
fn a_short_walk_is_not_worth_a_question() {
    let mut r = rt();
    r.start_session("write the report", Some(50), None);
    r.run(10 * MIN);
    r.on_activity(app("lockapp.exe", "Windows Default Lock Screen"));
    r.run(2 * MIN);
    r.on_activity(app("winword.exe", "report.docx - Word"));
    assert_eq!((r.minutes(), r.was_away), ((10, 0, 2), None));
    assert!(r.tick().is_empty());
}

#[test]
fn its_work_hands_the_drift_back_and_holds_for_goals_like_it() {
    let mut r = rt();
    r.start_session("design a poster", Some(50), None);
    r.on_activity(web("reddit.com", "r/graphic - what a poster"));
    r.on_activity(web("pinterest.com", "Ideas"));
    r.on_activity(web("reddit.com", "front page"));
    r.run(5 * MIN);
    let (_, drift, _) = r.minutes();
    assert!(drift >= 4, "{drift}");
    let said = r.correct(Observed::OnTask);
    let said = said.unwrap_or_else(|| panic!("reddit has a name"));
    assert_eq!(
        (said.place.as_str(), said.name.as_str()),
        ("reddit.com", "Reddit")
    );
    assert_eq!(r.minutes().1, 0, "none of it was drifting");
    assert_eq!(label(&r), Observed::OnTask);

    // It holds for a goal like this one, not for another.
    r.start_session("finish the poster design", None, None);
    assert_eq!(label(&r), Observed::OnTask);
    r.start_session("do my taxes", None, None);
    assert_eq!(label(&r), Observed::OffTask);
    // Always means always, and replaces what it covers.
    r.set_correction("reddit.com", None, Observed::OnTask);
    assert_eq!((label(&r), r.corrections().len()), (Observed::OnTask, 1));
    // Taken back, foci decides by itself again.
    r.remove_correction("reddit.com", None);
    assert_eq!((label(&r), r.corrections().len()), (Observed::OffTask, 0));
    assert!(r.store.corrections().is_ok_and(|c| c.is_empty()));
}

#[test]
fn corrections_are_remembered_and_old_spellings_cleaned_up() {
    let r = rt();
    for (place, label) in [
        ("m.youtube.com", Observed::OnTask),
        ("chrome.exe", Observed::OffTask),
        ("figma.exe", Observed::OffTask),
    ] {
        let c = foci_core::Correction {
            place: place.into(),
            goal: None,
            label,
        };
        r.store
            .put_correction(&c, 1)
            .unwrap_or_else(|e| panic!("{e}"));
    }
    let r = r.restart_after(MIN);
    let mut got: Vec<String> = r.corrections().into_iter().map(|c| c.place).collect();
    got.sort();
    assert_eq!(got, ["figma", "youtube.com"], "never a whole browser");
    let stored = r.store.corrections().unwrap_or_default();
    assert_eq!(stored.len(), 2);
}

#[test]
fn the_ai_is_asked_only_about_unclear_windows_at_work() {
    let mut r = rt();
    r.ai_ready = true;
    let unclear = || web("some-magazine.net", "The story of an unlikely idea");
    r.on_activity(unclear());
    assert!(r.take_judge_request().is_none(), "no session");
    r.start_session("write the report", None, None);
    let req = r.take_judge_request();
    let req = req.unwrap_or_else(|| panic!("expected a question"));
    assert_eq!(req.goal, "write the report");
    // Nothing new to ask about the same window, or about a clear one.
    r.on_activity(unclear());
    r.on_activity(app("winword.exe", "report.docx - Word"));
    assert!(r.take_judge_request().is_none());

    r.on_activity(unclear());
    assert!(checking(&r));
    r.on_verdict(&req, None);
    assert_eq!(label(&r), Observed::Unknown, "no answer changes nothing");
    assert!(!checking(&r), "and nobody waits for one");
    r.on_verdict(&req, Some(Observed::OffTask));
    assert_eq!(label(&r), Observed::OffTask);
    // An answer about the last goal says nothing about this one.
    r.start_session("find an idea for my story", None, None);
    r.on_verdict(&req, Some(Observed::OffTask));
    assert_ne!(label(&r), Observed::OffTask);
}

#[test]
fn a_browser_window_is_private_until_foci_knows_better() {
    let mut r = rt();
    r.ai_ready = true;
    r.start_session("write the report", None, None);
    let (site, title) = ("some-magazine.net", "The story of an unlikely idea");
    let place = |r: &Runtime| r.state().activity.map(|a| a.place).unwrap_or_default();
    // The browser has not said yet what window this is.
    r.on_activity(incognito(site, title));
    assert_eq!(place(&r), "Private window");
    assert!(r.take_judge_request().is_none() && !checking(&r));
    r.on_activity(web(site, title));
    assert_eq!(place(&r), site);
    assert!(r.take_judge_request().is_some() && checking(&r));
    r.on_activity(web(site, title));
    assert!(r.take_judge_request().is_none(), "asked once");
}

#[test]
fn a_call_in_front_freezes_the_glow() {
    let mut r = rt();
    r.start_session("write the report", None, None);
    let slack = |on_call| ActivityKind::TitleChanged {
        window: WindowInfo {
            app: "slack.exe".into(),
            title: "general - Slack".into(),
            on_call,
            ..WindowInfo::default()
        },
    };
    r.on_activity(slack(false));
    assert_eq!(label(&r), Observed::Beside);
    r.on_activity(slack(true));
    assert_eq!(label(&r), Observed::Neutral);
}

#[test]
fn a_block_grows_in_flow_only_if_you_like_it_to() {
    for (flow, ends) in [(true, 45), (false, 25)] {
        let mut r = rt();
        let mut s = r.settings.clone();
        s.flow = flow;
        r.save_settings(s);
        r.on_activity(app("winword.exe", "report.docx - Word"));
        r.start_session("write the report", Some(25), None);
        r.run((ends - 1) * MIN);
        assert!(!r.tracker.break_offered());
        r.run(MIN + 1_000);
        assert!(r.tracker.break_offered(), "flow: {flow}");
    }
}

#[test]
fn unticking_an_old_task_leaves_todays_count_alone() {
    let r = rt();
    let count = || r.store.counter(&r.today(), "tasks").unwrap_or(-1);
    let old = r.store.add_task("last week", 1, 0).unwrap_or(0);
    let _ = r.store.set_task_done(old, Some(1));
    r.set_task_done(old, false);
    assert_eq!(count(), 0);
    r.set_task_done(old, true);
    r.set_task_done(old, true);
    assert_eq!(count(), 1);
    r.set_task_done(old, false);
    assert_eq!(count(), 0);
}

#[test]
fn a_parked_thought_counts_and_an_empty_one_does_not() {
    let r = rt();
    assert!(r.park(" email Sam ") && !r.park("  "));
    assert_eq!(r.store.counter(&r.today(), "thoughts").unwrap_or(0), 1);
}

#[test]
fn viewing_the_deep_twice_writes_nothing_new() {
    let r = rt();
    let writes = || -> i64 {
        r.store
            .conn()
            .query_row("SELECT total_changes()", [], |x| x.get(0))
            .unwrap_or(-1)
    };
    r.deep_view();
    let before = writes();
    r.deep_view();
    assert_eq!(writes(), before);
}

#[test]
fn delete_all_forgets_what_memory_holds() {
    let mut r = rt();
    r.start_session("secret", None, None);
    r.on_activity(web("youtube.com", "a video"));
    r.correct(Observed::OnTask);
    let mut s = r.settings.clone();
    s.daily_target_minutes = 300;
    r.save_settings(s);
    r.run(2 * MIN);
    r.delete_all().unwrap_or_else(|e| panic!("{e}"));
    assert_eq!(r.settings, Settings::default());
    assert!(r.corrections().is_empty() && r.tracker.session().is_none());
    r.run(MIN);
    let r = r.restart_after(MIN);
    assert!(r.tracker.session().is_none(), "nothing comes back");
    assert_eq!(r.store.lifetime_focused_ms().unwrap_or(-1), 0);
}

#[test]
fn a_streak_counts_consecutive_days_at_half_target() {
    let r = rt();
    let today = NaiveDate::parse_from_str(&r.today(), "%Y-%m-%d").unwrap_or_else(|e| panic!("{e}"));
    // Yesterday and the day before are met, three days ago is just short.
    for (ago, minutes) in [(1_u64, 60_u32), (2, 90), (3, 59)] {
        let day = (today - chrono::Days::new(ago)).format("%Y-%m-%d");
        r.store
            .refresh_day(&day.to_string(), 120, i64::from(minutes) * 60_000, 0.0)
            .unwrap_or_else(|e| panic!("{e}"));
    }
    assert_eq!(r.streak(), 2);
}

#[test]
fn a_pill_pinned_in_an_older_version_stays_pinned() {
    for (stored, pinned) in [
        (r#"{"kind":"timer"}"#, true),
        ("true", true),
        ("null", false),
        ("false", false),
    ] {
        let store = Store::in_memory().unwrap_or_else(|e| panic!("{e}"));
        let value: serde_json::Value = serde_json::from_str(stored).unwrap_or_default();
        assert!(store.set("pinned", &value).is_ok());
        let r = Runtime::new(store, crate::config::focus());
        assert_eq!(r.state().pinned, pinned, "{stored}");
    }
}
