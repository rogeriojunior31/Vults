//! What a shell command does, read from the command line itself: a `cat` reads, a `grep` searches,
//! a `sed -i` or `> file` edits, and only the rest (builds, tests, scripts) runs. Every agent's
//! shell tool and every chat's go through here, so the bird acts out the step, not "a command".

use crate::Activity;

/// The activity of a whole command line. Its parts (`a && b`, `a | b`, `a; b`) are read one by
/// one, and the busiest wins: run over edit over search over read.
pub fn activity(command: &str) -> Activity {
    let (parts, writes) = split(command);
    let mut found = if writes { Some(Activity::Edit) } else { None };
    for words in parts {
        if let Some(a) = part(&words) {
            found = Some(match found {
                Some(b) if rank(b) >= rank(a) => b,
                _ => a,
            });
        }
    }
    found.unwrap_or(Activity::Run)
}

fn rank(a: Activity) -> u8 {
    match a {
        Activity::Read => 0,
        Activity::Search => 1,
        Activity::Edit => 2,
        _ => 3,
    }
}

/// One part's activity; None for a part that says nothing of the step (`cd`, `echo`).
fn part(words: &[String]) -> Option<Activity> {
    // `sudo`, `env X=1`, `timeout 5`, `X=1 cmd`: the command is the word after them.
    let mut rest = words;
    while let Some((first, tail)) = rest.split_first() {
        let skip = (first.contains('=') && !first.starts_with('-'))
            || matches!(
                first.as_str(),
                "sudo" | "env" | "command" | "nice" | "nohup" | "time" | "exec"
            )
            || (first == "timeout"
                && tail
                    .first()
                    .is_some_and(|w| w.chars().all(|c| c.is_ascii_digit() || c == 's')));
        if !skip {
            break;
        }
        rest = if first == "timeout" { &tail[1..] } else { tail };
    }
    let (cmd, args) = rest.split_first()?;
    let name = cmd.rsplit(['/', '\\']).next().unwrap_or(cmd).to_ascii_lowercase();
    let name = name.strip_suffix(".exe").unwrap_or(&name);
    // `-i`, `-i.bak`, `-pi`, `--in-place`: the file is rewritten where it is.
    let in_place = args
        .iter()
        .any(|a| a.starts_with("-i") || a.starts_with("--in-place") || a.starts_with("-pi"));
    Some(match name {
        "cd" | "pushd" | "popd" | "echo" | "printf" | "true" | "false" | ":" | "set" | "export"
        | "source" | "." => {
            return None;
        }
        "cat" | "head" | "tail" | "less" | "more" | "bat" | "wc" | "nl" | "file" | "stat" | "jq" | "yq"
        | "xxd" | "hexdump" | "od" | "readlink" | "realpath" | "pwd" | "type" | "get-content" | "gc" => {
            Activity::Read
        }
        "sed" | "perl" if in_place => Activity::Edit,
        "sed" | "awk" | "sort" | "uniq" | "cut" | "tr" | "column" | "diff" | "cmp" => Activity::Read,
        "grep" | "egrep" | "fgrep" | "rg" | "ag" | "ack" | "find" | "fd" | "ls" | "ll" | "dir" | "tree"
        | "du" | "which" | "whereis" | "where" | "locate" | "get-childitem" | "gci" | "select-string"
        | "sls" => Activity::Search,
        "mv" | "cp" | "rm" | "rmdir" | "mkdir" | "touch" | "ln" | "chmod" | "chown" | "tee" | "patch"
        | "truncate" | "install" | "set-content" | "add-content" | "out-file" | "new-item"
        | "remove-item" | "copy-item" | "move-item" | "rename-item" | "ni" | "del" | "copy" | "move"
        | "ren" => Activity::Edit,
        "git" => git(args),
        _ => Activity::Run,
    })
}

fn git(args: &[String]) -> Activity {
    // `git -C dir status`: the subcommand is the first word that is not an option or its value.
    let mut it = args.iter();
    let sub = loop {
        match it.next().map(String::as_str) {
            Some("-C" | "-c" | "--git-dir" | "--work-tree") => {
                it.next();
            }
            Some(w) if w.starts_with('-') => {}
            other => break other.unwrap_or_default(),
        }
    };
    match sub {
        "status" | "log" | "diff" | "show" | "blame" | "shortlog" | "describe" | "rev-parse" | "ls-files"
        | "ls-tree" | "cat-file" | "reflog" => Activity::Read,
        "grep" => Activity::Search,
        // With no name after it, `git branch -a` or `git worktree list` only lists.
        "branch" | "tag" | "remote" | "worktree" | "stash"
            if args.iter().skip_while(|a| a.as_str() != sub).skip(1).all(|a| {
                (a.starts_with('-') && !matches!(a.as_str(), "-d" | "-D" | "-m" | "-M" | "--delete"))
                    || a == "list"
            }) =>
        {
            Activity::Search
        }
        "add" | "commit" | "apply" | "mv" | "rm" | "checkout" | "switch" | "restore" | "stash" | "merge"
        | "rebase" | "reset" | "cherry-pick" | "revert" | "am" | "branch" | "tag" | "worktree" | "clean" => {
            Activity::Edit
        }
        _ => Activity::Run,
    }
}

/// The command's parts, each as its words, and whether it writes a file through `>` or `>>`
/// (`2>&1` and `> /dev/null` write none). Quotes are kept together, as a shell reads them.
fn split(command: &str) -> (Vec<Vec<String>>, bool) {
    let mut parts = vec![Vec::new()];
    let mut word = String::new();
    let mut quote: Option<char> = None;
    let mut writes = false;
    let mut redirect = false;
    let mut chars = command.chars().peekable();
    let end_word =
        |word: &mut String, parts: &mut Vec<Vec<String>>, redirect: &mut bool, writes: &mut bool| {
            if word.is_empty() {
                return;
            }
            if *redirect {
                let target = word.to_ascii_lowercase();
                if !matches!(
                    target.as_str(),
                    "/dev/null" | "nul" | "$null" | "/dev/stderr" | "/dev/stdout"
                ) {
                    *writes = true;
                }
                *redirect = false;
            } else if let Some(last) = parts.last_mut() {
                last.push(std::mem::take(word));
            }
            word.clear();
        };
    while let Some(c) = chars.next() {
        match (quote, c) {
            (Some(q), c) if c == q => quote = None,
            (Some(_), c) => word.push(c),
            (None, '\'' | '"') => quote = Some(c),
            (None, '\\') => {
                if let Some(n) = chars.next() {
                    word.push(n);
                }
            }
            (None, '>') => {
                // `2>&1`: the stream number before it is not a word of the command.
                if word.chars().all(|c| c.is_ascii_digit()) {
                    word.clear();
                }
                end_word(&mut word, &mut parts, &mut redirect, &mut writes);
                if chars.peek() == Some(&'>') {
                    chars.next();
                }
                if chars.peek() == Some(&'&') {
                    chars.next();
                    while chars.peek().is_some_and(char::is_ascii_digit) {
                        chars.next();
                    }
                } else {
                    redirect = true;
                }
            }
            (None, '<') => end_word(&mut word, &mut parts, &mut redirect, &mut writes),
            (None, '|' | ';' | '&' | '\n' | '(' | ')') => {
                end_word(&mut word, &mut parts, &mut redirect, &mut writes);
                if parts.last().is_some_and(|p| !p.is_empty()) {
                    parts.push(Vec::new());
                }
            }
            (None, c) if c.is_whitespace() => end_word(&mut word, &mut parts, &mut redirect, &mut writes),
            (None, c) => word.push(c),
        }
    }
    end_word(&mut word, &mut parts, &mut redirect, &mut writes);
    parts.retain(|p| !p.is_empty());
    (parts, writes)
}

#[cfg(test)]
mod tests {
    use super::activity;
    use crate::Activity::{Edit, Read, Run, Search};

    #[test]
    fn a_command_is_what_it_does() {
        for (command, want) in [
            ("cat src/main.rs", Read),
            ("head -n 20 README.md", Read),
            ("sed -n 10,40p lib.rs", Read),
            ("git status", Read),
            ("git -C app diff --stat", Read),
            ("grep -rn \"a|b\" src", Search),
            ("rg TODO", Search),
            ("find . -name '*.rs'", Search),
            ("ls -la", Search),
            ("cat log.txt | grep error | head", Search),
            ("sed -i 's/a/b/' x.rs", Edit),
            ("mv a.txt b.txt", Edit),
            ("rm -rf build", Edit),
            ("echo hi > out.txt", Edit),
            ("git commit -m 'fix: a; b'", Edit),
            ("git branch -a", Search),
            ("git branch -D old", Edit),
            ("git worktree list", Search),
            ("perl -pi -e 's/a/b/' x", Edit),
            ("cargo test", Run),
            ("npm run build", Run),
            ("cd app && cargo build 2>&1 | tail -20", Run),
            ("ls > /dev/null 2>&1", Search),
            ("RUST_LOG=debug cargo run", Run),
            ("sudo rm /tmp/x", Edit),
            ("timeout 30 grep -r x .", Search),
            ("python script.py", Run),
            ("echo done", Run),
            ("", Run),
        ] {
            assert_eq!(activity(command), want, "{command}");
        }
    }
}
