use super::*;

#[test]
fn flow_extends_twice_then_offers_a_break() {
    let mut t = Tracker::new(FocusConfig::default(), 0);
    t.start_session(0, "write the essay", Some(25));
    t.observe(0, Observed::OnTask);
    let mut events = vec![];
    for s in 1..=60 * 60 {
        events.extend(t.tick(s * 1000));
    }
    assert_eq!(
        events,
        vec![
            CoreEvent::FlowExtended { extensions: 1 },
            CoreEvent::FlowExtended { extensions: 2 },
            CoreEvent::BlockEnded { blocks_done: 1 },
            CoreEvent::BlockRolled,
        ]
    );
    // The next block runs since the last one ended, at 45 minutes.
    let s = t.session().unwrap_or_else(|| unreachable!());
    assert_eq!((s.block.started_at, s.blocks_done), (45 * 60_000, 1));
}

#[test]
fn drifting_blocks_end_without_extension() {
    let mut t = Tracker::new(FocusConfig::default(), 0);
    t.start_session(0, "x", Some(25));
    t.observe(0, Observed::OnTask);
    t.observe(23 * 60_000, Observed::OffTask);
    let mut events = vec![];
    for s in 1..=26 * 60 {
        events.extend(t.tick(s * 1000));
    }
    assert_eq!(events, vec![CoreEvent::BlockEnded { blocks_done: 1 }]);
}

#[test]
fn breaks_forgive_and_end_on_their_own() {
    let mut t = Tracker::new(FocusConfig::default(), 0);
    t.start_session(0, "x", Some(1));
    t.observe(0, Observed::OffTask);
    t.tick(120_000);
    assert!(t.engine().d() > 0.5);
    t.start_break(120_000, Some(5));
    t.observe(121_000, Observed::OffTask); // youtube during a break is fine
    assert_eq!(t.phase(), Phase::Break);
    let ev = t.tick(421_000);
    assert_eq!(ev, vec![CoreEvent::BreakEnded]);
    assert_eq!(t.engine().d(), 0.0);
    assert_eq!(t.phase(), Phase::Focus);
}

#[test]
fn summary_reports_quality() {
    let mut t = Tracker::new(FocusConfig::default(), 0);
    t.start_session(0, "x", None);
    t.observe(0, Observed::OnTask);
    for s in 1..=600 {
        t.tick(s * 1000);
    }
    let sum = t.end_session(600_000).unwrap_or_else(|| unreachable!());
    assert_eq!(sum.totals.focused_ms, 600_000);
    assert!((sum.totals.quality() - 10.0).abs() < 1e-6);
    assert_eq!(sum.blocks_done, 0, "ten minutes are not a block");
}

#[test]
fn a_new_block_forgets_the_drift_of_the_one_before() {
    let mut t = Tracker::new(FocusConfig::default(), 0);
    // The drift average needs one-second steps, as the app's ticker takes.
    let run = |t: &mut Tracker, from: u64, to: u64| {
        for s in from..=to {
            t.tick(s * 1000);
        }
    };
    t.start_session(0, "x", Some(25));
    t.observe(0, Observed::OffTask);
    run(&mut t, 1, 300);
    assert!(t.block_totals().mean_d() > 0.5);
    t.start_break(300_000, Some(5));
    t.resume_work(600_000, Some(25));
    t.observe(600_000, Observed::OnTask);
    // Drift cools within a minute; measure a long clean block.
    run(&mut t, 601, 1_800);
    assert!(t.block_totals().mean_d() < 0.05);
    assert!(t.session_totals().mean_d() > 0.1);
}

/// Tick once a second, as the app does.
fn run(t: &mut Tracker, from_s: u64, to_s: u64) -> Vec<CoreEvent> {
    (from_s..=to_s).flat_map(|s| t.tick(s * 1000)).collect()
}

fn at_work(minutes: u32) -> Tracker {
    let mut t = Tracker::new(FocusConfig::default(), 0);
    t.start_session(0, "x", Some(minutes));
    t.observe(0, Observed::OnTask);
    t
}

#[test]
fn a_block_waits_while_nobody_is_there() {
    let mut t = at_work(25);
    run(&mut t, 1, 600);
    t.observe(600_000, Observed::Away);
    run(&mut t, 601, 1_800);
    let s = t.session().unwrap_or_else(|| unreachable!());
    assert_eq!(s.block.paused_ms, 1_200_000);
    t.observe(1_800_000, Observed::OffTask);
    // 10 of the 25 minutes were used, so it ends 15 minutes from now.
    assert_eq!(run(&mut t, 1_801, 2_699), vec![]);
    assert_eq!(
        run(&mut t, 2_700, 2_700),
        vec![CoreEvent::BlockEnded { blocks_done: 1 }]
    );
}

#[test]
fn later_blocks_keep_the_chosen_length() {
    let mut t = at_work(90);
    t.start_break(60_000, Some(5));
    assert_eq!(t.tick(360_000), vec![CoreEvent::BreakEnded]);
    let planned = |t: &Tracker| t.session().map(|s| s.block.planned_ms / 60_000);
    assert_eq!(planned(&t), Some(90));
    t.start_break(400_000, Some(5));
    t.resume_work(410_000, None);
    assert_eq!(planned(&t), Some(90));
}

#[test]
fn a_break_that_ends_while_away_does_not_bring_you_back() {
    let mut t = at_work(25);
    t.start_break(60_000, Some(5));
    t.observe(100_000, Observed::Away);
    assert_eq!(t.tick(360_000), vec![CoreEvent::BreakEnded]);
    assert_eq!(t.phase(), Phase::Away);
    // The new block has not started running either.
    t.tick(960_000);
    let s = t.session().unwrap_or_else(|| unreachable!());
    assert_eq!(s.block.ends_at(), 960_000 + 25 * 60_000);
}

#[test]
fn a_few_minutes_are_not_a_block_but_a_quarter_of_an_hour_is() {
    let mut t = at_work(50);
    t.start_break(5 * 60_000, None);
    assert_eq!(t.session().map(|s| s.blocks_done), Some(0));
    t.resume_work(6 * 60_000, None);
    t.observe(6 * 60_000, Observed::OnTask);
    t.start_break(21 * 60_000, None);
    assert_eq!(t.session().map(|s| s.blocks_done), Some(1));
}

#[test]
fn a_block_can_be_made_longer_or_shorter() {
    let mut t = at_work(25);
    let end = |t: &Tracker| t.session().map(|s| s.block.ends_at() / 60_000);
    t.extend(60_000, 10);
    assert_eq!(end(&t), Some(35));
    t.extend(60_000, -20);
    assert_eq!(end(&t), Some(15));
    t.extend(10 * 60_000, -20);
    assert_eq!(end(&t), Some(11), "never into the past");
    // After the end, more time means from now.
    t.observe(10 * 60_000, Observed::OffTask);
    assert_eq!(run(&mut t, 601, 780).len(), 1);
    assert!(t.break_offered());
    t.extend(13 * 60_000, 5);
    assert_eq!((end(&t), t.break_offered()), (Some(18), false));
}

#[test]
fn a_saved_session_goes_on_and_the_gap_is_time_away() {
    let mut t = at_work(25);
    run(&mut t, 1, 300);
    t.observe(300_000, Observed::OffTask);
    run(&mut t, 301, 400);
    let saved = t.snapshot().unwrap_or_else(|| unreachable!());
    let mut back = Tracker::restore(FocusConfig::default(), saved.clone(), 700_000);
    assert_eq!(back.phase(), Phase::Away);
    assert_eq!(back.engine().d(), t.engine().d());
    back.observe(700_000, Observed::OnTask);
    let got = back.session_totals();
    assert_eq!(got.focused_ms, t.session_totals().focused_ms);
    assert_eq!(got.drift_ms, t.session_totals().drift_ms);
    assert_eq!(got.away_ms, 300_000);
    let s = back.session().unwrap_or_else(|| unreachable!());
    assert_eq!(s.block.ends_at(), 25 * 60_000 + 300_000);
    // Saving again gives the same session.
    let again = back.snapshot().unwrap_or_else(|| unreachable!());
    assert_eq!(again.session.started_at, saved.session.started_at);
    assert!(Tracker::new(FocusConfig::default(), 0).snapshot().is_none());
}

#[test]
fn forgiving_reaches_back_past_the_current_block() {
    let mut t = at_work(25);
    t.observe(0, Observed::OffTask);
    run(&mut t, 1, 300);
    let first = t.session_totals();
    t.start_break(300_000, Some(5));
    t.resume_work(310_000, None);
    t.observe(310_000, Observed::OnTask);
    run(&mut t, 311, 400);
    let block = t.block_totals();
    t.forgive(first.drift_ms, first.d_seconds);
    assert_eq!(t.session_totals().drift_ms, 0);
    assert_eq!(t.session_totals().focused_ms, 390_000);
    assert_eq!(t.block_totals().focused_ms, block.focused_ms);
}

#[test]
fn leaving_counts_from_the_last_sign_of_life() {
    let mut t = at_work(25);
    run(&mut t, 1, 600);
    // Four minutes without input: they left at minute six.
    t.leave(600_000, 240_000);
    let got = t.session_totals();
    assert_eq!((got.focused_ms, got.away_ms), (360_000, 240_000));
    assert_eq!(t.gone_since(), Some(360_000));
    t.leave(700_000, 340_000);
    assert_eq!(t.session_totals().focused_ms, 360_000);
    assert_eq!(t.session_totals().away_ms, 340_000, "leaving twice is once");
    t.observe(900_000, Observed::OnTask);
    let s = t.session().unwrap_or_else(|| unreachable!());
    assert_eq!(s.block.paused_ms, 540_000);
}

#[test]
fn time_on_paper_can_be_claimed() {
    let mut t = at_work(25);
    run(&mut t, 1, 300);
    t.observe(300_000, Observed::Away);
    run(&mut t, 301, 900);
    t.observe(900_000, Observed::OnTask);
    t.claim(900_000, 600_000);
    let got = t.session_totals();
    assert_eq!((got.focused_ms, got.away_ms), (900_000, 0));
    let s = t.session().unwrap_or_else(|| unreachable!());
    assert_eq!(
        s.block.ends_at(),
        25 * 60_000,
        "the block went on meanwhile"
    );
    assert!(!t.trace().contains('a'));
}

#[test]
fn the_trace_follows_the_session() {
    let mut t = at_work(25);
    run(&mut t, 1, 60);
    t.start_break(60_000, Some(1));
    run(&mut t, 61, 90);
    assert_eq!(t.trace(), "00b");
    assert_eq!(t.snapshot().map(|s| s.trace.trace()), Some("00b".into()));
    let sum = t.end_session(90_000).unwrap_or_else(|| unreachable!());
    assert_eq!(sum.trace, "00b");
}

const M: u64 = 60_000;

fn minutes(t: Totals) -> (u64, u64, u64) {
    let min = |ms: u64| (ms + M / 2) / M;
    (min(t.focused_ms), min(t.drift_ms), min(t.away_ms))
}

#[test]
fn what_was_in_front_after_you_left_was_nobodys_drift() {
    let mut t = at_work(50);
    run(&mut t, 1, 600);
    // A feed is opened, and they get up at once.
    t.observe(600_000, Observed::OffTask);
    run(&mut t, 601, 845);
    assert_eq!(t.engine().d(), 1.0);
    t.leave(845_000, 240_000);
    let got = t.session_totals();
    assert_eq!(
        (got.focused_ms, got.drift_ms, got.away_ms),
        (605_000, 0, 240_000)
    );
    assert_eq!(
        (got.mean_d(), t.engine().d()),
        (0.0, 0.0),
        "as they left it"
    );
    assert_eq!(t.trace(), format!("{}aaaaaaaa", "0".repeat(20)));
}

#[test]
fn drifting_until_you_left_was_drifting() {
    let mut t = at_work(50);
    t.observe(0, Observed::OffTask);
    run(&mut t, 1, 90);
    let then = (t.session_totals(), t.engine().d());
    run(&mut t, 91, 330);
    t.leave(330_000, 240_000);
    let got = t.session_totals();
    assert_eq!((got.focused_ms, got.drift_ms), (15_000, 75_000));
    assert!((got.d_seconds - then.0.d_seconds).abs() < 1e-9);
    assert!((t.engine().d() - then.1).abs() < 1e-9);
}

/// A block of 25 minutes that has just reached its end.
fn finished_block() -> Tracker {
    let mut t = at_work(25);
    t.configure(SessionConfig {
        flow_extension_max: 0,
        ..SessionConfig::default()
    });
    assert_eq!(
        run(&mut t, 1, 25 * 60),
        [CoreEvent::BlockEnded { blocks_done: 1 }]
    );
    t
}

#[test]
fn walking_away_from_a_finished_block_is_the_break() {
    let mut t = finished_block();
    // They get up a minute later, which shows after four minutes without input.
    run(&mut t, 25 * 60 + 1, 30 * 60);
    t.leave(30 * M, 4 * M);
    let s = t.session().unwrap_or_else(|| unreachable!());
    assert_eq!(
        (s.block.kind, s.block.started_at / M),
        (BlockKind::Break, 26)
    );
    assert_eq!((s.blocks_done, t.phase()), (1, Phase::Break));
    // It ends by itself, and the next block waits for them.
    let out = run(&mut t, 30 * 60 + 1, 40 * 60);
    assert!(out.ends_with(&[CoreEvent::BreakEnded]), "{out:?}");
    assert_eq!(t.phase(), Phase::Away);
    t.observe(40 * M, Observed::OnTask);
    let s = t.session().unwrap_or_else(|| unreachable!());
    assert_eq!(
        (s.block.kind, s.block.ends_at() / M),
        (BlockKind::Work, 40 + 25)
    );
    assert_eq!(
        minutes(t.session_totals()),
        (26, 0, 4),
        "a break is not absence"
    );
    assert_eq!(t.trace().matches('b').count(), 20, "{}", t.trace());
}

#[test]
fn a_break_is_a_break_wherever_you_spend_it() {
    let mut t = at_work(25);
    run(&mut t, 1, 600);
    t.start_break(10 * M, Some(10));
    run(&mut t, 601, 960);
    t.leave(16 * M, 4 * M);
    assert_eq!(t.phase(), Phase::Break);
    run(&mut t, 961, 1_190);
    t.observe(1_190_000, Observed::OnTask);
    run(&mut t, 1_191, 1_320);
    assert_eq!(minutes(t.session_totals()), (12, 0, 0));
    assert_eq!(
        t.trace(),
        format!("{0}{1}0000", "0".repeat(20), "b".repeat(20))
    );
}

#[test]
fn a_session_ended_later_is_as_long_as_you_were_there() {
    let mut t = finished_block();
    run(&mut t, 25 * 60 + 1, 29 * 60);
    t.leave(29 * M, 4 * M);
    run(&mut t, 29 * 60 + 1, 85 * 60);
    let s = t.end_session(25 * M).unwrap_or_else(|| unreachable!());
    assert_eq!((minutes(s.totals), s.blocks_done), ((25, 0, 0), 1));
    assert_eq!((s.ended_at / M, s.trace), (25, "0".repeat(50)));
}
