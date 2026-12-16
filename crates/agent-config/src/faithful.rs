//! A JSON file's own text kept wherever its value did not change. serde_json renders every value
//! its own way (shortest floats, raw non-ASCII, a final newline); Claude Code's `~/.claude.json`
//! has longer floats, escapes some characters and not others, and no final newline, so an edit
//! of one key would show, and write, dozens of lines it never touched. Each rendered line that
//! means what the file's line in its place meant takes the file's text back.
use serde_json::Value;
use similar::{DiffOp, TextDiff};

/// `rendered` (serde_json's text of the edited value) with the file's lines wherever they hold
/// the same thing. Falls back to `rendered` unless the result reads as the same value.
pub(crate) fn like(original: &[u8], rendered: String) -> String {
    let before = original.strip_prefix(b"\xEF\xBB\xBF").unwrap_or(original);
    let before = String::from_utf8_lossy(before).replace("\r\n", "\n");
    let old: Vec<&str> = before.split_inclusive('\n').collect();
    let new: Vec<&str> = rendered.split_inclusive('\n').collect();
    let mut out = String::with_capacity(rendered.len());
    for op in TextDiff::from_lines(before.as_str(), rendered.as_str()).ops() {
        match *op {
            DiffOp::Equal { old_index, len, .. } => old[old_index..old_index + len]
                .iter()
                .for_each(|l| line(&mut out, l)),
            DiffOp::Delete { .. } => {}
            DiffOp::Insert {
                new_index, new_len, ..
            } => new[new_index..new_index + new_len]
                .iter()
                .for_each(|l| line(&mut out, l)),
            DiffOp::Replace {
                old_index,
                old_len,
                new_index,
                new_len,
            } => {
                for (i, line) in new[new_index..new_index + new_len].iter().enumerate() {
                    let kept = (old_len == new_len)
                        .then(|| old[old_index + i])
                        .filter(|o| same(o, line));
                    self::line(&mut out, kept.unwrap_or(line));
                }
            }
        }
    }
    // The file's own end: Claude Code writes no newline after the last brace.
    if !before.is_empty() && !before.ends_with('\n') {
        out.pop();
    }
    let reads_same =
        serde_json::from_str::<Value>(&out).ok() == serde_json::from_str::<Value>(&rendered).ok();
    if reads_same { out } else { rendered }
}

/// One line, ended: the file's last line may have had no newline.
fn line(out: &mut String, text: &str) {
    out.push_str(text.strip_suffix('\n').unwrap_or(text));
    out.push('\n');
}

/// Two lines that say the same thing: the same value under the same key, the same comma.
fn same(old: &str, new: &str) -> bool {
    let (old, new) = (old.trim(), new.trim());
    if old.ends_with(',') != new.ends_with(',') {
        return false;
    }
    let (old, new) = (old.trim_end_matches(','), new.trim_end_matches(','));
    let read = |line: &str| {
        serde_json::from_str::<Value>(&format!("{{{line}}}"))
            .or_else(|_| serde_json::from_str::<Value>(&format!("[{line}]")))
            .ok()
    };
    matches!((read(old), read(new)), (Some(a), Some(b)) if a == b)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn edit(original: &str) -> String {
        let mut v: Value = serde_json::from_str(original).unwrap();
        v["added"] = Value::from(true);
        like(
            original.as_bytes(),
            format!("{}\n", serde_json::to_string_pretty(&v).unwrap()),
        )
    }

    #[test]
    fn only_the_edited_key_changes_however_the_file_wrote_the_rest() {
        // A long float, an escaped dot and a raw one, an escaped backslash, no final newline;
        // non-ASCII written as Rust escapes to keep this file ASCII.
        let original = "{\n  \"cost\": 426.74775589999837,\n  \"a\": \"Fable \\u00b7 one\",\n  \"b\": \"two \u{b7} three\",\n  \"c\": \"\\\\u2013\"\n}";
        let out = edit(original);
        assert_eq!(
            out,
            "{\n  \"cost\": 426.74775589999837,\n  \"a\": \"Fable \\u00b7 one\",\n  \"b\": \"two \u{b7} three\",\n  \"c\": \"\\\\u2013\",\n  \"added\": true\n}"
        );
    }

    #[test]
    fn a_needed_comma_or_a_final_newline_is_never_lost() {
        let out = edit("{\n  \"a\": 1\n}\n");
        assert_eq!(out, "{\n  \"a\": 1,\n  \"added\": true\n}\n");
        // An empty file is serde_json's text as it is.
        assert_eq!(like(b"", "{}\n".into()), "{}\n");
    }
}
