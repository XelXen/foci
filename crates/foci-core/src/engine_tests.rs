use super::*;

fn run(steps: &[(u64, Observed)], until_s: u64) -> Engine {
    let mut e = Engine::new(DriftConfig::default(), 0);
    let mut i = 0;
    for t in 0..=until_s {
        while i < steps.len() && steps[i].0 == t {
            e.observe(t * 1000, steps[i].1);
            i += 1;
        }
        e.advance(t * 1000);
    }
    e
}

#[test]
fn a_ten_second_blip_costs_nothing() {
    let e = run(
        &[
            (0, Observed::OnTask),
            (30, Observed::OffTask),
            (40, Observed::OnTask),
        ],
        60,
    );
    assert_eq!(e.d(), 0.0);
}

#[test]
fn doom_scroll_reaches_half_at_one_minute() {
    let e = run(&[(0, Observed::OffTask)], 60);
    assert!((e.d() - 0.5).abs() < 1e-6, "{}", e.d());
}

#[test]
fn neutral_freezes() {
    let mut e = run(&[(0, Observed::OffTask)], 90);
    let d = e.d();
    e.observe(90_000, Observed::Neutral);
    e.advance(400_000);
    assert_eq!(e.d(), d);
}

#[test]
fn unknown_becomes_on_task_after_judging_window() {
    let mut e = run(&[(0, Observed::OffTask)], 90);
    e.observe(90_000, Observed::Unknown);
    e.advance(109_000);
    assert_eq!(e.class(), ActivityClass::Neutral);
    e.advance(140_000);
    assert_eq!(e.class(), ActivityClass::OnTask);
    assert!(e.d() < 0.1);
}

#[test]
fn beside_the_goal_is_free_for_a_while_then_drifts() {
    let mut e = run(&[(0, Observed::Beside)], 240);
    assert_eq!((e.class(), e.d()), (ActivityClass::OffTask, 0.0));
    e.advance(255_000); // the usual grace
    assert_eq!(e.d(), 0.0);
    e.advance(300_000);
    assert!((e.d() - 0.5).abs() < 1e-6, "{}", e.d());
    // Two minutes of work earn one minute back.
    e.observe(300_000, Observed::OnTask);
    e.observe(420_000, Observed::Beside);
    e.advance(479_000);
    assert_eq!(e.class(), ActivityClass::Neutral);
    e.advance(480_000);
    assert_eq!(e.class(), ActivityClass::OffTask);
    // A break clears the account.
    e.observe(500_000, Observed::Break);
    e.observe(501_000, Observed::Beside);
    e.advance(740_000);
    assert_eq!(e.class(), ActivityClass::Neutral);
}

#[test]
fn time_is_split_into_focused_drifting_and_away() {
    let e = run(
        &[
            (0, Observed::OnTask),
            (60, Observed::OffTask), // 15 s of it are a glance
            (120, Observed::Away),
            (180, Observed::OnTask),
            (200, Observed::Break),
        ],
        300,
    );
    let t = e.totals();
    assert_eq!(
        (t.focused_ms, t.drift_ms, t.away_ms),
        (95_000, 45_000, 60_000)
    );
}

#[test]
fn away_starts_once() {
    let mut e = run(&[(0, Observed::OnTask), (10, Observed::Away)], 20);
    e.observe(30_000, Observed::Away);
    assert_eq!(e.away_since(), Some(10_000));
}

#[test]
fn going_back_is_as_if_it_had_not_happened() {
    let steps = [(0, Observed::OnTask), (60, Observed::OffTask)];
    let mut e = run(&steps, 400);
    for to in [350, 200, 90, 30] {
        let then = run(&steps, to);
        e.rewind(to * 1000);
        assert_eq!((e.now(), e.d()), (then.now(), then.d()));
        assert_eq!(e.totals(), then.totals());
    }
    // Between two steps, and no further back than it remembers.
    let mut e = run(&[(0, Observed::OnTask)], 1_000);
    e.rewind(999_400);
    assert_eq!(e.totals().focused_ms, 999_400);
    e.rewind(0);
    assert_eq!(e.now(), 400_000);
    assert_eq!(e.totals().focused_ms, 400_000);
}

#[test]
fn a_correction_hands_the_drift_back() {
    let mut e = run(&[(0, Observed::OnTask), (100, Observed::OffTask)], 200);
    let t = e.totals();
    assert!(t.drift_ms > 0 && t.mean_d() > 0.0);
    e.forgive(t.drift_ms, t.d_seconds);
    let t = e.totals();
    assert_eq!((t.focused_ms, t.drift_ms), (200_000, 0));
    assert_eq!(t.mean_d(), 0.0);
    // Never more than there was.
    e.forgive(1_000_000, 1e9);
    assert_eq!(e.totals().focused_ms, 200_000);
}

#[test]
fn q_is_minutes_times_one_minus_mean_d() {
    let e = run(&[(0, Observed::OnTask)], 600);
    assert!((e.totals().quality() - 10.0).abs() < 1e-6);
}
