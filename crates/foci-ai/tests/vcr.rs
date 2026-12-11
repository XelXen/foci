//! Router behaviour against recorded replies: fallback, 404 skipping, breaker, rate.

use foci_ai::*;

fn router(tape: Vec<Result<Reply>>, judge: &[&str]) -> Router {
    let routing = Routing {
        base_url: String::new(),
        rpm: 600,
        judge: judge.iter().map(|s| s.to_string()).collect(),
        summary: vec![],
        assistant: vec![],
    };
    Router::new(
        Endpoint {
            base_url: "https://example.test/v1".into(),
            key: Some("k".into()),
        },
        routing,
        Box::new(Vcr::new(tape)),
    )
}

fn msgs() -> Vec<(&'static str, String)> {
    vec![("user", "hi".into())]
}

#[test]
fn first_model_answers() {
    let r = router(
        vec![Vcr::chat(r#"{"label":"on_task","confidence":0.8}"#)],
        &["a", "b"],
    );
    let t = r.chat(Role::Judge, &msgs(), 40).unwrap_or_default();
    assert_eq!(
        parse_verdict(&t).map(|v| v.0),
        Some(foci_core::Observed::OnTask)
    );
}

#[test]
fn a_404_model_is_skipped_for_good() {
    let r = router(
        vec![Vcr::status(404), Vcr::chat("ok"), Vcr::chat("again")],
        &["gone", "alive"],
    );
    assert_eq!(r.chat(Role::Judge, &msgs(), 40), Ok("ok".into()));
    assert_eq!(
        r.chat(Role::Judge, &msgs(), 40),
        Ok("again".into()),
        "second call goes straight to the live model"
    );
}

#[test]
fn empty_content_falls_through() {
    let r = router(
        vec![Vcr::chat(""), Vcr::chat("fine")],
        &["reasoner", "plain"],
    );
    assert_eq!(r.chat(Role::Judge, &msgs(), 40), Ok("fine".into()));
}

#[test]
fn breaker_opens_after_repeated_failures() {
    let r = router(
        vec![
            Vcr::status(503),
            Vcr::status(503),
            Vcr::status(503),
            Vcr::chat("never"),
        ],
        &["m"],
    );
    for _ in 0..3 {
        assert!(r.chat(Role::Judge, &msgs(), 40).is_err());
    }
    assert_eq!(r.chat(Role::Judge, &msgs(), 40), Err(AiError::CircuitOpen));
    assert!(r.circuit_open());
}

#[test]
fn bad_key_does_not_try_other_models() {
    let r = router(
        vec![Vcr::status(401), Vcr::chat("should not be used")],
        &["a", "b"],
    );
    assert_eq!(r.chat(Role::Judge, &msgs(), 40), Err(AiError::Status(401)));
}

#[test]
fn no_models_means_no_call() {
    let r = router(vec![], &[]);
    assert_eq!(r.chat(Role::Judge, &msgs(), 40), Err(AiError::NoModel));
}

#[test]
fn routing_file_parses_the_shipped_config() {
    let f =
        RoutingFile::parse(include_str!("../../../config/model-routing.json")).unwrap_or_default();
    let nim = f.provider("nim");
    assert!(nim.base_url.starts_with("https://"));
    assert!(!nim.judge.is_empty());
    assert!(f.provider("local").base_url.contains("localhost"));
}
