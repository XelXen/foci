use super::*;

/// Half past two in the afternoon.
const NOW: f64 = 14.5 * 60.0;

fn said(text: &str) -> Option<Action> {
    quick_parse(text, NOW)
}

fn start(intent: &str, minutes: Option<u32>) -> Option<Action> {
    let intent = intent.into();
    Some(Action::StartSession { intent, minutes })
}

/// The goal decides what counts as work, so none of its words may get lost.
#[test]
fn the_goal_survives_every_way_to_start() {
    for (text, goal, minutes) in [
        (
            "start 25 min on the quarterly report",
            "the quarterly report",
            Some(25),
        ),
        ("Focus on Rust lifetimes", "Rust lifetimes", None),
        ("start the essay", "the essay", None),
        ("focus on the report for 45 min", "the report", Some(45)),
        (
            "focus on the report for about 45 min.",
            "the report",
            Some(45),
        ),
        ("focus for an hour on biology", "biology", Some(60)),
        ("start a 50 min session on taxes", "taxes", Some(50)),
        ("begin: fix the bug", "fix the bug", None),
        ("start - fix the bug", "fix the bug", None),
        ("work on the talk for 1h 30m", "the talk", Some(90)),
        ("work 25 min on the talk", "the talk", Some(25)),
        ("start 1h30m on Kant", "Kant", Some(90)),
        ("start 1.5 hours on Kant.", "Kant", Some(90)),
        ("start an hour and a half on Kant", "Kant", Some(90)),
        ("let’s work on Kant for two hours", "Kant", Some(120)),
        ("start working on my thesis now", "my thesis", None),
        ("start a new design for work", "a new design for work", None),
        ("start deep work on block diagrams", "block diagrams", None),
        (
            "focus on a new deep learning paper",
            "a new deep learning paper",
            None,
        ),
        ("start 25 on the report", "the report", Some(25)),
        ("25 min on the report", "the report", Some(25)),
        ("start 25", "", Some(25)),
        ("study biology for 45 min", "study biology", Some(45)),
        ("Finish the report, 45 min", "Finish the report", Some(45)),
        ("start 1 hour 30 on the report", "the report", Some(90)),
        ("start focus", "", None),
        ("start 25 min", "", Some(25)),
        ("start 6 hours on the thesis", "the thesis", Some(180)),
        // "3 math" is not three minutes, and "for 101" is a course.
        ("work on 10 marketing slides", "10 marketing slides", None),
        ("start 3 math problems", "3 math problems", None),
        ("focus on 1984", "1984", None),
        ("start the reading for 101", "the reading for 101", None),
        ("start on why cats purr?", "why cats purr?", None),
        ("focus on break-even analysis", "break-even analysis", None),
    ] {
        assert_eq!(said(text), start(goal, minutes), "{text}");
    }
}

#[test]
fn breaks_begin_and_end() {
    let rest = |minutes| Some(Action::StartBreak { minutes });
    for (text, minutes) in [
        ("break", None),
        ("take a break", None),
        ("break 15 min", Some(15)),
        ("break for 10", Some(10)),
        ("I need a 10 min break", Some(10)),
        ("give me a break", None),
        ("start a break", None),
        ("Pause.", None),
        ("5 more min of break", Some(5)),
        ("time for a coffee break", None),
    ] {
        assert_eq!(said(text), rest(minutes), "{text}");
    }
    for text in [
        "back to work",
        "I'm back",
        "resume",
        "end the break",
        "break is over",
        "skip the break",
    ] {
        assert_eq!(said(text), Some(Action::ResumeWork), "{text}");
    }
}

#[test]
fn a_block_gets_more_time_and_a_session_ends() {
    for text in [
        "10 more min",
        "add 10 min",
        "extend by 10",
        "+ 10 more minutes please",
    ] {
        assert_eq!(said(text), Some(Action::Extend { minutes: 10 }), "{text}");
    }
    for text in [
        "done",
        "finished.",
        "I'm done for today",
        "stop working on this",
        "end the session",
        "done with chapter 3",
    ] {
        assert_eq!(said(text), Some(Action::EndSession), "{text}");
    }
}

#[test]
fn thoughts_are_kept_as_they_were_typed() {
    for (text, kept) in [
        ("park: email Sam", "email Sam"),
        ("park:email Sam", "email Sam"),
        ("park call Sam at 10:30", "call Sam at 10:30"),
        (
            "Note to self: renew the passport now",
            "renew the passport now",
        ),
        ("remember to water İpek's plants", "water İpek's plants"),
        ("Note that the API is down.", "the API is down"),
        ("idea: is it 10 min too long?", "is it 10 min too long?"),
    ] {
        let text_kept = Some(Action::ParkThought { text: kept.into() });
        assert_eq!(said(text), text_kept, "{text}");
    }
}

#[test]
fn reminders_know_lengths_and_the_clock() {
    let hours = |h: f64| h * 60.0;
    for (text, label, in_minutes) in [
        ("remind me in 10 min to stretch", "stretch", 10.0),
        ("remind me to stretch in 10 min", "stretch", 10.0),
        ("remind me in 10 to stretch", "stretch", 10.0),
        (
            "remind me after 20 min to check the oven",
            "check the oven",
            20.0,
        ),
        ("remind me in 1 hour 30 to leave", "leave", 90.0),
        ("remind me in half an hour to call Sam", "call Sam", 30.0),
        (
            "remind me in a quarter of an hour about the oven",
            "the oven",
            15.0,
        ),
        (
            "remind me to call Sam in five minutes about the offer",
            "call Sam about the offer",
            5.0,
        ),
        (
            "remind me to walk for 10 min in 2 hours",
            "walk for 10 min",
            120.0,
        ),
        ("remind me in 10 min to plan friday", "plan friday", 10.0),
        ("alarm 2h to call the bank", "call the bank", 120.0),
        ("set a timer for 10 min", "Reminder", 10.0),
        ("start a timer for 10 min", "Reminder", 10.0),
        ("10 min timer", "Reminder", 10.0),
        ("timer 10 min for the eggs", "the eggs", 10.0),
        // The clock says 14:30.
        ("remind me at 5 pm to call Sam", "call Sam", hours(2.5)),
        (
            "remind me at 5pm to walk for 10 min",
            "walk for 10 min",
            hours(2.5),
        ),
        ("remind me to call Sam at 17:45", "call Sam", hours(3.25)),
        ("remind me at 3 to call Sam", "call Sam", hours(0.5)),
        ("remind me at 2 to sleep", "sleep", hours(11.5)),
        ("remind me at 9 a.m. to run", "run", hours(18.5)),
        ("set an alarm for 6:30 pm", "Reminder", hours(4.0)),
        ("remind me at noon to eat", "eat", hours(21.5)),
        ("remind me at midnight to sleep", "sleep", hours(9.5)),
    ] {
        let label = label.into();
        assert_eq!(
            said(text),
            Some(Action::AddAlarm { label, in_minutes }),
            "{text}"
        );
    }
}

#[test]
fn the_daily_goal_is_a_length() {
    let goal = |minutes| Some(Action::SetDailyTarget { minutes });
    assert_eq!(said("goal 3 hours"), goal(180));
    assert_eq!(said("goal 3"), goal(180));
    assert_eq!(said("goal: 2.5"), goal(150));
    assert_eq!(said("goal 90"), goal(90));
    assert_eq!(said("set my daily goal to 90 min"), goal(90));
}

/// Better no command than the wrong one: these go to the AI, or get a hint.
#[test]
fn what_only_sounds_like_a_command_is_none() {
    for text in [
        "",
        "?",
        "how was my week?",
        "finish the report",
        "end the essay with a question",
        "stop in 10 min",
        "stop procrastinating",
        "break in 10 min",
        "break down the report",
        "break?",
        "25 min?",
        "20 min is too short for me",
        "goal: write 3 pages",
        "goal",
        "start in 10 min",
        "I was away for 20 min",
        "study biology",
        "read for 20 min?",
        "start the timer",
        "remind me to call Sam",
        "remind me tomorrow at 9 to call Sam",
        "remind me at 9 on friday to call Sam",
        "remind me at home to call Sam",
        "remind me at 25:00 to call Sam",
        "more",
        "endpoint is broken",
        "notebook ideas",
        "stopwatch",
        "breakfast at 9",
        "startup plan",
        "back pain exercises",
    ] {
        assert_eq!(said(text), None, "{text}");
    }
}
