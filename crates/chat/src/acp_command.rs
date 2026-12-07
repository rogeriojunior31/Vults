//! A command an ACP agent asks to run, as its card shows it: the keys that may come with it and
//! its words read back as a shell would.
use serde_json::Value;

/// The keys a command's input may hold besides its command and its folder: anything else could
/// change what runs, unseen on the card.
const COMMAND_KEYS: &[&str] = &[
    "command",
    "cmd",
    "cwd",
    "workdir",
    "dir_path",
    "directory",
    "description",
    "timeout",
    "is_background",
];

/// Every key of a command's input is one the card can stand behind. Grok Build also names the
/// shell of the same command line (`variant`): a known shell changes nothing the card does not
/// say, any other value is input it doesn't know.
pub(crate) fn known(raw: &Value) -> bool {
    raw.as_object().is_none_or(|o| {
        o.iter().all(|(k, v)| {
            COMMAND_KEYS.contains(&k.as_str())
                || (k == "variant" && matches!(v.as_str(), Some("Bash" | "PowerShell")))
        })
    })
}

/// A command's words as a shell would read them back: each part that needs it quoted.
pub(crate) fn shell_words(parts: &[Value]) -> Option<String> {
    let words: Vec<String> = parts
        .iter()
        .map(|p| p.as_str().map(str::to_string))
        .collect::<Option<_>>()?;
    let quoted: Vec<String> = words
        .iter()
        .map(|w| {
            let plain = !w.is_empty()
                && w.chars()
                    .all(|c| c.is_ascii_alphanumeric() || "-_./=:,+@%".contains(c));
            if plain {
                w.clone()
            } else {
                format!("'{}'", w.replace('\'', "'\\''"))
            }
        })
        .collect();
    Some(quoted.join(" "))
}
