use super::*;

fn window(class: &str, title: &str) -> vults_platform::focus::Window {
    vults_platform::focus::Window {
        class: class.into(),
        title: title.into(),
        pid: None,
        identity: "test".into(),
    }
}

#[test]
fn context_prefers_session_cwd_and_rejects_ambiguous_titles_and_unrelated_apps() {
    let cache = Cache::default();
    let entry = |root: &str, word: &str| Entry {
        root: root.into(),
        roost: "owner/nexora".into(),
        words: vec![word.into()],
    };
    cache.insert(entry("/work/nexora", "First"));
    let editor = window("code", "README - nexora - Visual Studio Code");
    assert_eq!(cache.words(&editor, None), ["First"]);
    assert!(cache.words(&window("firefox", "nexora"), None).is_empty());
    assert!(cache.words(&window("code", "nexora-extra"), None).is_empty());
    assert!(cache.words(&window("code", "other"), None).is_empty());
    cache.insert(entry("/other/nexora", "Second"));
    assert!(cache.words(&editor, None).is_empty());
    assert_eq!(
        cache.words(&window("kitty", "shell"), Some("/other/nexora/src")),
        ["Second"]
    );
    assert!(cache.words(&editor, Some("/unknown")).is_empty());
    assert_eq!(
        cache.words(&window("code", "/work/nexora - Code"), None),
        ["First"]
    );
    cache.insert(entry("/work/nexora", "Refreshed"));
    assert_eq!(
        cache.words(&window("kitty", "shell"), Some("/work/nexora")),
        ["Refreshed"]
    );
    for n in 0..PROJECTS {
        cache.insert(entry(&format!("/cache/{n}"), "Bounded"));
    }
    assert_eq!(cache.0.lock().unwrap().len(), PROJECTS);
    assert!(cache.words(&editor, Some("/work/nexora")).is_empty());
}
