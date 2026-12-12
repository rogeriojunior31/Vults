//! A connector described by a pack (`crates/packs`, kind `connector`) instead of compiled in: its
//! lists read with GETs to the one host its manifest names, each GET admitted by the app's gate
//! under `pack:<id>`, its token (if any) from the keyring entry of its own pack, and news when an
//! item appears or a watched field changes. Nothing here runs a pack's text: paths, pointers and
//! labels are data the pack crate already checked; they only pick from the service's answer.
use crate::{Connector, Error, Event, Gate, Level, Poll, Snapshot};
use serde_json::{Map, Value, json};
use std::sync::Arc;
use std::time::{Duration, Instant};
use vults_core::SafeUrl;
use vults_packs::{Kind, Manifest, connector::Spec};

pub const INVALID: &str = "The service returned incomplete or invalid data. The previous snapshot is kept.";
pub const FAILED: &str = "Could not read the service. Check the connection and try again.";
pub const AUTH: &str = "Check this connector's token in Settings.";
const MAX_BYTES: usize = 1024 * 1024;
const MAX_ITEMS: usize = 500;

#[derive(Debug)]
pub struct Declarative {
    /// `pack:<id>`: its switch, budget and trace in the gate.
    id: &'static str,
    pack: &'static str,
    spec: Spec,
    #[cfg(test)]
    fixture: Option<(String, Option<String>)>,
}

/// A connector's id for a pack: the gate keys its switch, budget and trace by it.
pub fn feature(pack: &str) -> String {
    format!("pack:{pack}")
}

impl Declarative {
    /// The connector a checked manifest describes. Its ids are leaked once: a pack's connector
    /// lives as long as the app, and the gate and the keyring take them as `&'static str`:
    /// build one per pack, when packs load, never per poll.
    pub fn new(manifest: &Manifest) -> Result<Self, String> {
        let spec = match (&manifest.kind, &manifest.connector) {
            (Kind::Connector, Some(spec)) => spec.clone(),
            _ => return Err(format!("pack {:?} is not a connector", manifest.id)),
        };
        // A manifest's fields are public: check it again here, whoever built it.
        if !vults_packs::is_id(&manifest.id) {
            return Err(format!("pack {:?}: not a pack id", manifest.id));
        }
        vults_packs::connector::check(&spec, &manifest.id, &manifest.permissions)
            .map_err(|e| format!("pack {:?}: {e}", manifest.id))?;
        // The app's own rule for a service base has the last word.
        if SafeUrl::service_base(&spec.base).as_deref() != Some(spec.base.as_str()) {
            return Err(format!("pack {:?}: its base is not a service base", manifest.id));
        }
        Ok(Self {
            id: Box::leak(feature(&manifest.id).into_boxed_str()),
            pack: Box::leak(manifest.id.clone().into_boxed_str()),
            spec,
            #[cfg(test)]
            fixture: None,
        })
    }

    fn base(&self) -> &str {
        #[cfg(test)]
        if let Some((base, _)) = &self.fixture {
            return base;
        }
        &self.spec.base
    }

    async fn read(
        &self,
        client: &reqwest::Client,
        gate: &dyn Gate,
        token: Option<&str>,
    ) -> Result<Snapshot, Error> {
        let mut snapshot = Snapshot::new();
        for list in &self.spec.lists {
            for page in 1..=list.pages {
                let path = match (list.pages, list.path.contains('?')) {
                    (1, _) => list.path.clone(),
                    (_, true) => format!("{}&page={page}", list.path),
                    (_, false) => format!("{}?page={page}", list.path),
                };
                let body = self.get(client, gate, token, &path).await?;
                let items = body
                    .pointer(&list.items)
                    .and_then(Value::as_array)
                    .ok_or_else(invalid)?;
                for item in items {
                    let key = match item.pointer(&list.key) {
                        Some(Value::String(s)) if plain(s, 200) => s.clone(),
                        Some(Value::Number(n)) => n.to_string(),
                        _ => return Err(invalid()),
                    };
                    let title = item
                        .pointer(&list.title)
                        .and_then(Value::as_str)
                        .filter(|s| plain(s, 500))
                        .ok_or_else(invalid)?;
                    // A link only under the service's own base: a pack cannot point the user elsewhere.
                    let url = list
                        .url
                        .as_deref()
                        .and_then(|p| item.pointer(p)?.as_str())
                        .and_then(|raw| SafeUrl::for_service(raw, &self.spec.base))
                        .map(|u| u.as_str().to_owned());
                    let mut watch = Map::new();
                    for p in &list.watch {
                        match item.pointer(p).unwrap_or(&Value::Null) {
                            v @ (Value::Null | Value::Bool(_) | Value::Number(_)) => {
                                watch.insert(p.clone(), v.clone())
                            }
                            Value::String(s) if plain(s, 200) => watch.insert(p.clone(), json!(s)),
                            _ => return Err(invalid()),
                        };
                    }
                    let value = json!({"title": title, "url": url, "label": list.label, "watch": watch});
                    // Two items with one key would make news out of the order they came in.
                    if snapshot.insert(format!("{}:{key}", list.id), value).is_some()
                        || snapshot.len() > MAX_ITEMS
                    {
                        return Err(invalid());
                    }
                }
                if items.is_empty() {
                    break;
                }
            }
        }
        Ok(snapshot)
    }

    async fn get(
        &self,
        client: &reqwest::Client,
        gate: &dyn Gate,
        token: Option<&str>,
        path: &str,
    ) -> Result<Value, Error> {
        if !gate.allow(self.id) {
            return Err(Error::Budget);
        }
        // Dropped mid-request (the poll's deadline), it is still traced, as a failure.
        let mut traced = Traced {
            gate,
            id: self.id,
            started: Instant::now(),
            ok: false,
        };
        let result = self.fetch(client, token, path).await;
        traced.ok = result.is_ok();
        result
    }

    async fn fetch(&self, client: &reqwest::Client, token: Option<&str>, path: &str) -> Result<Value, Error> {
        let mut request = client
            .get(format!("{}{path}", self.base()))
            .header(reqwest::header::ACCEPT, "application/json");
        if let (Some(auth), Some(token)) = (&self.spec.auth, token) {
            let mut value = reqwest::header::HeaderValue::from_str(&format!("{}{token}", auth.prefix))
                .map_err(|_| Error::Auth(AUTH.into()))?;
            value.set_sensitive(true);
            request = request.header(auth.header.as_str(), value);
        }
        let mut response = request.send().await.map_err(|_| Error::Other(FAILED.into()))?;
        match response.status().as_u16() {
            200 => {}
            401 | 403 => return Err(Error::Auth(AUTH.into())),
            429 => {
                let wait = response
                    .headers()
                    .get("retry-after")
                    .and_then(|h| h.to_str().ok()?.parse::<u64>().ok());
                return Err(Error::RateLimited {
                    retry_after: Duration::from_secs(wait.unwrap_or(900).clamp(60, 86_400)),
                });
            }
            _ => return Err(Error::Other(FAILED.into())),
        }
        if response
            .content_length()
            .is_some_and(|len| len > MAX_BYTES as u64)
        {
            return Err(invalid());
        }
        let mut bytes = Vec::new();
        while let Some(chunk) = response.chunk().await.map_err(|_| Error::Other(FAILED.into()))? {
            if bytes.len() + chunk.len() > MAX_BYTES {
                return Err(invalid());
            }
            bytes.extend_from_slice(&chunk);
        }
        serde_json::from_slice(&bytes).map_err(|_| invalid())
    }
}

impl Connector for Declarative {
    fn id(&self) -> &'static str {
        self.id
    }
    fn interval(&self, _: &Snapshot) -> Duration {
        Duration::from_secs(self.spec.interval)
    }
    fn poll(&self) -> Poll<'_> {
        // Every GET is admitted on its own: never one admission for many requests.
        Box::pin(async { Err(Error::Budget) })
    }
    fn poll_admitted(&self, gate: Arc<dyn Gate>) -> Poll<'_> {
        Box::pin(async move {
            let token = self.token_off_thread().await?;
            let client = reqwest::Client::builder()
                // Straight to the host, whose address was checked: a proxy would resolve it again.
                .no_proxy()
                .dns_resolver(Arc::new(PublicOnly))
                .redirect(reqwest::redirect::Policy::none())
                .timeout(Duration::from_secs(15))
                .build()
                .map_err(|_| Error::Other(FAILED.into()))?;
            tokio::time::timeout(
                Duration::from_secs(60),
                self.read(&client, &*gate, token.as_deref()),
            )
            .await
            .map_err(|_| Error::Other(FAILED.into()))?
        })
    }
    fn diff(&self, before: &Snapshot, after: &Snapshot) -> Vec<Event> {
        let mut out = Vec::new();
        for (key, now) in after {
            let event = |news: String, topic: &String| Event {
                connector: self.id.into(),
                key: news,
                topic: Some(topic.clone()),
                level: Level::Info,
                // The service's own words for the item and the pack's for the list: nothing
                // of the app's is pieced together here.
                title: now["title"].as_str().unwrap_or_default().into(),
                detail: now["label"].as_str().unwrap_or_default().into(),
                url: now["url"].as_str().map(str::to_owned),
                story: None,
            };
            match before.get(key) {
                None => out.push(event(format!("{key}:new"), key)),
                Some(was) => {
                    let (old, new) = (&was["watch"], &now["watch"]);
                    for (field, value) in new.as_object().into_iter().flatten() {
                        if old.get(field) != Some(value) {
                            let shown: String = value.to_string().chars().take(100).collect();
                            // A topic per field: one change never retires another's news.
                            out.push(event(format!("{key}:{field}={shown}"), &format!("{key}:{field}")));
                        }
                    }
                }
            }
        }
        out
    }
}

impl Declarative {
    async fn token_off_thread(&self) -> Result<Option<String>, Error> {
        let (auth, pack) = (self.spec.auth.is_some(), self.pack);
        if !auth {
            return Ok(None);
        }
        #[cfg(test)]
        if let Some((_, token)) = &self.fixture {
            return token.clone().map(Some).ok_or_else(|| Error::Auth(AUTH.into()));
        }
        // The keyring can block (a locked Secret Service): never on the runtime's workers.
        match tokio::task::spawn_blocking(move || vults_secrets::get(vults_secrets::Secret::Pack(pack))).await
        {
            Ok(Ok(Some(t))) if valid_token(&t) => Ok(Some(t)),
            _ => Err(Error::Auth(AUTH.into())),
        }
    }
}

fn valid_token(token: &str) -> bool {
    !token.is_empty() && token.len() <= 4096 && token.bytes().all(|c| c.is_ascii_graphic())
}

/// Text from the service that goes on a line: bounded, nothing that hides or reorders it.
fn plain(s: &str, limit: usize) -> bool {
    !s.trim().is_empty() && s.chars().count() <= limit && !s.chars().any(vults_packs::is_hidden_mark)
}

/// Reports one admitted request to the gate when it ends, however it ends.
struct Traced<'a> {
    gate: &'a dyn Gate,
    id: &'static str,
    started: Instant,
    ok: bool,
}
impl Drop for Traced<'_> {
    fn drop(&mut self) {
        self.gate.done(self.id, self.ok, self.started.elapsed());
    }
}

/// Resolves a pack's host and refuses it when it lands on this computer or its network: a
/// pack's token and reads go to the internet service it named, never to a name pointed at
/// loopback, a private range or link-local.
struct PublicOnly;
impl reqwest::dns::Resolve for PublicOnly {
    fn resolve(&self, name: reqwest::dns::Name) -> reqwest::dns::Resolving {
        let host = name.as_str().to_owned();
        Box::pin(async move {
            let found: Vec<_> = tokio::net::lookup_host((host.as_str(), 0)).await?.collect();
            if found.is_empty() || found.iter().any(|a| !public(a.ip())) {
                return Err("the connector's host is not a public address".into());
            }
            Ok(Box::new(found.into_iter()) as reqwest::dns::Addrs)
        })
    }
}

fn public(ip: std::net::IpAddr) -> bool {
    use std::net::IpAddr;
    match ip {
        IpAddr::V4(v) => {
            let [a, b, ..] = v.octets();
            !(v.is_loopback()
                || v.is_private()
                || v.is_link_local()
                || v.is_unspecified()
                || v.is_broadcast()
                || v.is_documentation()
                || a == 0
                || (a == 192 && b == 0 && v.octets()[2] == 0)
                || (a == 198 && (18..20).contains(&b))
                || (a == 100 && (64..128).contains(&b))
                || a >= 224)
        }
        IpAddr::V6(v) => {
            let s = v.segments();
            let o = v.octets();
            let v4 = |at: usize| IpAddr::V4(std::net::Ipv4Addr::new(o[at], o[at + 1], o[at + 2], o[at + 3]));
            // An IPv4 address carried inside (mapped, compatible, NAT64, 6to4) is judged as itself.
            // ::a.b.c.d, ::ffff:a.b.c.d, ::ffff:0:a.b.c.d (SIIT) and NAT64 keep it in the last 32 bits.
            let tail = (s[..4] == [0; 4] && matches!((s[4], s[5]), (0, 0) | (0, 0xffff) | (0xffff, 0)))
                || (s[0] == 0x64 && s[1] == 0xff9b);
            let inner = if tail && !v.is_loopback() && !v.is_unspecified() {
                Some(v4(12))
            } else if s[0] == 0x2002 {
                Some(v4(2))
            } else {
                None
            };
            match inner {
                Some(ip) => public(ip),
                None => {
                    !(v.is_loopback()
                        || v.is_unspecified()
                        || v.is_multicast()
                        || (s[0] & 0xfe00) == 0xfc00
                        || (s[0] & 0xffc0) == 0xfe80)
                }
            }
        }
    }
}

fn invalid() -> Error {
    Error::Partial(INVALID.into())
}

#[cfg(test)]
#[path = "declarative_tests.rs"]
mod tests;
