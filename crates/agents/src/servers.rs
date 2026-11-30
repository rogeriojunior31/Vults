//! Local servers named in a finished tool call's output (B2): `http://localhost:5173/` from Vite,
//! `127.0.0.1:8000` from a Python server. Read from every string in the hook's payload, after
//! dropping terminal colors (Vite paints the port). Only this computer's addresses are kept, as an
//! origin (`http://localhost:5173`): nothing else is ever offered to open.

use serde_json::Value;

/// Distinct servers one call may add.
const MAX: usize = 3;
/// Bytes of payload text read, at most: a server's banner is near the start of its output.
const READ: usize = 256 * 1024;

/// The local servers a payload names, in the order they appear.
pub fn local_servers(payload: &Value) -> Vec<String> {
    let mut found = Vec::new();
    let mut budget = READ;
    walk(payload, &mut |text| {
        if found.len() >= MAX || budget == 0 {
            return;
        }
        let take = text.len().min(budget);
        let mut end = take;
        while !text.is_char_boundary(end) {
            end -= 1;
        }
        budget -= end;
        for url in scan(&plain(&text[..end])) {
            if found.len() < MAX && !found.contains(&url) {
                found.push(url);
            }
        }
    });
    found
}

fn walk(v: &Value, f: &mut impl FnMut(&str)) {
    match v {
        Value::String(s) => f(s),
        Value::Array(a) => a.iter().for_each(|x| walk(x, f)),
        Value::Object(o) => o.values().for_each(|x| walk(x, f)),
        _ => {}
    }
}

/// The text without ANSI escape sequences.
fn plain(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut chars = text.chars().peekable();
    while let Some(c) = chars.next() {
        if c == '\u{1b}' {
            if chars.peek() == Some(&'[') {
                chars.next();
                for c in chars.by_ref() {
                    if c.is_ascii_alphabetic() {
                        break;
                    }
                }
            }
        } else {
            out.push(c);
        }
    }
    out
}

/// Every `host:port` of this computer in `text`, as an http(s) origin.
fn scan(text: &str) -> Vec<String> {
    const HOSTS: [(&str, &str); 4] = [
        ("localhost:", "localhost"),
        ("127.0.0.1:", "127.0.0.1"),
        ("0.0.0.0:", "localhost"),
        ("[::1]:", "[::1]"),
    ];
    let mut out: Vec<(usize, String)> = Vec::new();
    for (needle, host) in HOSTS {
        let mut from = 0;
        while let Some(at) = text[from..].find(needle) {
            let start = from + at;
            from = start + needle.len();
            // A longer name ending in one of these (`mylocalhost:`) is not this computer.
            if text[..start]
                .chars()
                .next_back()
                .is_some_and(|c| c.is_ascii_alphanumeric() || c == '.' || c == '-')
            {
                continue;
            }
            let digits: String = text[from..]
                .chars()
                .take_while(char::is_ascii_digit)
                .take(6)
                .collect();
            let Ok(port) = digits.parse::<u32>() else { continue };
            if !(1..=65535).contains(&port) || digits.len() > 5 {
                continue;
            }
            let scheme = if text[..start].ends_with("https://") {
                "https"
            } else {
                "http"
            };
            out.push((start, format!("{scheme}://{host}:{port}")));
        }
    }
    // In the order the text names them, each once.
    out.sort_by_key(|(at, _)| *at);
    let mut seen = Vec::new();
    for (_, url) in out {
        if !seen.contains(&url) {
            seen.push(url);
        }
    }
    seen
}

#[cfg(test)]
mod tests {
    use super::local_servers;
    use serde_json::json;

    #[test]
    fn a_dev_servers_banner_names_its_origin_even_in_color() {
        let payload = json!({ "tool_response": { "stdout": "  VITE v5  ready\n  \u{1b}[32m➜\u{1b}[39m  Local:   \u{1b}[36mhttp://localhost:\u{1b}[1m5173\u{1b}[22m/\u{1b}[39m\n  ➜  Network: use --host" } });
        assert_eq!(local_servers(&payload), vec!["http://localhost:5173"]);
    }

    #[test]
    fn only_this_computers_addresses_and_each_once() {
        let payload = json!({ "out": "Serving on 0.0.0.0:8000 and http://127.0.0.1:8000/docs; see https://example.com:443 and mylocalhost:9 and localhost:99999",
            "again": "http://127.0.0.1:8000" });
        assert_eq!(
            local_servers(&payload),
            vec!["http://localhost:8000", "http://127.0.0.1:8000"]
        );
        assert!(local_servers(&json!({ "out": "nothing here" })).is_empty());
    }

    #[test]
    fn https_is_kept_and_at_most_three() {
        let payload =
            json!({ "out": "https://localhost:8443 localhost:1 localhost:2 localhost:3 localhost:4" });
        let found = local_servers(&payload);
        assert_eq!(found.len(), 3);
        assert_eq!(found[0], "https://localhost:8443");
    }
}
