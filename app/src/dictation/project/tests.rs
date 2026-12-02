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

#[test]
fn a_distros_words_are_kept_by_its_own_root_and_found_by_a_window_that_names_the_folder() {
    use vults_protocol::bridge::ops::Words;
    let cache = Cache::default();
    let mut words = vec!["Kestrel".to_string(), "bad\nword".to_string(), "x".repeat(200)];
    words.extend((0..400).map(|n| format!("module{n}")));
    let entry = distro_entry(Words {
        root: Some("/home/ana/kestrel".into()),
        name: "ana/kestrel".into(),
        words,
    })
    .unwrap();
    assert_eq!(entry.words.len(), vults_workspace::words::WORDS);
    assert!(entry.words.contains(&"Kestrel".to_string()));
    assert!(!entry.words.iter().any(|w| w.contains('\n') || w.len() > 128));
    cache.insert(entry);
    // An editor whose title names the folder gets the distro project's words.
    let editor = window("code", "main.rs - kestrel - Visual Studio Code");
    assert!(cache.words(&editor, None).contains(&"Kestrel".to_string()));
    // Outside a repository, or a root that is no path of a distro: nothing is kept.
    assert!(distro_entry(Words::default()).is_none());
    let windows = Words {
        root: Some("C:\\proj".into()),
        ..Default::default()
    };
    assert!(distro_entry(windows).is_none());
}
