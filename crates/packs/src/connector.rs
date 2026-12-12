//! A declarative connector: what a `connector` pack asks a service for and how its answer becomes
//! news, as data. Only read-only HTTPS GETs to the one host its `net:` permission names, a few
//! pages of a few lists, fields picked by JSON Pointer; no expression, condition or loop, so a pack
//! stays data (a connector that needs logic is compiled in, as Gitea's is). `crates/connectors`
//! runs it through the app's network gate.
use serde::Deserialize;

/// Lists in one connector, at most.
pub const MAX_LISTS: usize = 8;
/// Pages of one list, at most.
pub const MAX_PAGES: u8 = 5;
/// Fields one list watches for changes, at most.
pub const MAX_WATCH: usize = 4;
/// Requests a connector may plan in a day (its lists × pages × polls): within the gate's budget
/// for a connector (`app/src/gate.rs`, `CONNECTOR_BUDGET`), so a pack never runs it dry.
pub const MAX_REQUESTS_PER_DAY: u64 = 3000;
const DAY: u64 = 86_400;
/// The shortest wait between polls, in seconds: a pack cannot make the app hammer a service.
pub const MIN_INTERVAL: u64 = 60;
pub const MAX_INTERVAL: u64 = 86_400;

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Spec {
    /// The service's API base: `https://host[:port]/path/`, the host its `net:` permission names.
    pub base: String,
    /// How the user's token is sent, kept in the OS keyring under the pack's id; none: no token.
    #[serde(default)]
    pub auth: Option<Auth>,
    /// Seconds between polls.
    pub interval: u64,
    pub lists: Vec<List>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Auth {
    /// `Authorization` or an `X-…` header the service reads its token from.
    pub header: String,
    /// What goes before the token, such as `token ` or `Bearer `.
    #[serde(default)]
    pub prefix: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct List {
    /// Its name in snapshot keys: lower-case letters, digits and dashes.
    pub id: String,
    /// Path and query under `base`, such as `notifications?all=false`.
    pub path: String,
    /// JSON Pointer to the array of items in the answer; empty: the answer is the array.
    #[serde(default)]
    pub items: String,
    /// Pages to read, each with `page=<n>` added (1 to 5).
    #[serde(default = "one")]
    pub pages: u8,
    /// JSON Pointer, in an item, to its stable id (text or number).
    pub key: String,
    /// JSON Pointer to its title, shown as the news.
    pub title: String,
    /// JSON Pointer to its link, kept only under `base`'s origin.
    #[serde(default)]
    pub url: Option<String>,
    /// JSON Pointers whose change is news (an item that appears always is).
    #[serde(default)]
    pub watch: Vec<String>,
    /// The pack's own word for the list, shown with its news ("Notifications").
    pub label: String,
}

fn one() -> u8 {
    1
}

/// Checks a connector's spec against its pack's permissions: an error says what is wrong.
/// `parse` runs it; a connector built from a manifest runs it again (its fields are public).
pub fn check(spec: &Spec, pack: &str, permissions: &[String]) -> Result<(), String> {
    let host = host_of(&spec.base).ok_or("its base must be https://host/path/ on a named host")?;
    let mut net = Vec::new();
    let mut secret = false;
    for p in permissions {
        if let Some(h) = p.strip_prefix("net:") {
            net.push(h);
        } else if p.strip_prefix("secret:") == Some(pack) {
            secret = true;
        } else {
            return Err(format!("permission {p:?} is not one a connector may ask for"));
        }
    }
    // One host, the base's: the pack's whole reach is what the user reads in its permissions.
    if net != [host] {
        return Err(format!("it must ask for exactly net:{host}, its base's host"));
    }
    if spec.auth.is_some() != secret {
        return Err(format!(
            "a token needs secret:{pack}, and secret:{pack} needs auth"
        ));
    }
    if let Some(auth) = &spec.auth {
        let header = auth.header.to_ascii_lowercase();
        if !(header == "authorization" || header.starts_with("x-"))
            || !auth
                .header
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b == b'-')
            || auth.prefix.len() > 20
            || !auth
                .prefix
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b == b' ')
        {
            return Err("its auth header must be Authorization or X-…, its prefix a plain word".into());
        }
    }
    if !(MIN_INTERVAL..=MAX_INTERVAL).contains(&spec.interval) {
        return Err(format!(
            "its interval is {MIN_INTERVAL} to {MAX_INTERVAL} seconds"
        ));
    }
    if spec.lists.is_empty() || spec.lists.len() > MAX_LISTS {
        return Err(format!("it reads 1 to {MAX_LISTS} lists"));
    }
    let pages: u64 = spec.lists.iter().map(|l| u64::from(l.pages)).sum();
    if pages * DAY / spec.interval > MAX_REQUESTS_PER_DAY {
        return Err(format!(
            "its lists and pages at its interval ask for over {MAX_REQUESTS_PER_DAY} requests a day"
        ));
    }
    let mut ids = Vec::new();
    for l in &spec.lists {
        let bad = |what: &str| Err(format!("list {:?}: {what}", l.id));
        if !(1..=30).contains(&l.id.len())
            || !l
                .id
                .bytes()
                .all(|b| matches!(b, b'a'..=b'z' | b'0'..=b'9' | b'-'))
            || ids.contains(&&l.id)
        {
            return bad("its id is unique, lower-case letters, digits and dashes");
        }
        ids.push(&l.id);
        if !is_request_path(&l.path) {
            return bad("its path is a plain path and query under the base");
        }
        if !(1..=MAX_PAGES).contains(&l.pages) {
            return bad("it reads 1 to 5 pages");
        }
        // The connector adds page=<n>; one already there would be read twice, the same page.
        if l.pages > 1 && l.path.split(['?', '&']).skip(1).any(|p| p.starts_with("page=")) {
            return bad("its path has no page= of its own when it reads pages");
        }
        let pointers = [&l.items, &l.key, &l.title]
            .into_iter()
            .chain(&l.url)
            .chain(&l.watch);
        if pointers.into_iter().any(|p| !is_pointer(p)) || l.key.is_empty() || l.title.is_empty() {
            return bad("its fields are JSON Pointers (/a/b), key and title given");
        }
        if l.watch.len() > MAX_WATCH {
            return bad("it watches at most 4 fields");
        }
        if l.label.trim().is_empty()
            || l.label.chars().count() > 40
            || l.label.chars().any(crate::is_hidden_mark)
        {
            return bad("its label is a short plain word");
        }
    }
    Ok(())
}

/// The host (with its port) of an HTTPS base that ends in `/`, written as the URL standard writes
/// it: a name, never an IP literal in any spelling (`0x7f.1` is 127.0.0.1) or a loopback name. What
/// a name resolves to is the connector's to check when it connects (`crates/connectors`).
pub fn host_of(base: &str) -> Option<&str> {
    let url = url::Url::parse(base).ok()?;
    let host = match url.host()? {
        url::Host::Domain(d) => d,
        _ => return None,
    };
    let authority = base.strip_prefix("https://")?.split('/').next()?;
    let written = match url.port() {
        Some(p) => format!("{host}:{p}"),
        None => host.to_owned(),
    };
    let plain = |s: &str| {
        s.bytes()
            .all(|b| matches!(b, b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.'))
    };
    let ok = base.len() <= 200
        // Canonical as written: no default port, case, credentials or dot segment folded away.
        && url.as_str() == base
        && authority == written
        && base.ends_with('/')
        && url.query().is_none()
        && url.fragment().is_none()
        && url.port() != Some(0)
        // `localhost.` is localhost: a trailing dot would slip past the names below.
        && !host.ends_with('.')
        && host.contains('.')
        && host != "localhost"
        && !host.ends_with(".localhost")
        && url.path().trim_matches('/').split('/').all(|s| s.is_empty() || plain(s));
    ok.then_some(authority)
}

/// A path and query under the base: never a scheme, `..`, an absolute path or a fragment.
fn is_request_path(p: &str) -> bool {
    let (path, query) = p.split_once('?').unwrap_or((p, ""));
    !path.is_empty()
        && p.len() <= 300
        && !path.starts_with('/')
        && path.split('/').all(|s| {
            !s.is_empty()
                && s != "."
                && s != ".."
                && s.bytes()
                    .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.'))
        })
        && query
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'=' | b'&' | b','))
}

/// A JSON Pointer (RFC 6901) of plain parts, or empty for the whole value.
fn is_pointer(p: &str) -> bool {
    p.is_empty()
        || (p.len() <= 100
            && p.starts_with('/')
            && p[1..].split('/').all(|s| {
                !s.is_empty()
                    && s.bytes()
                        .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_'))
            }))
}
