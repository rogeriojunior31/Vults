//! Nest navigation state: record search queries and Flock selection presentation.

use crate::NEST;

#[derive(Default)]
struct RecordQueries {
    history: String,
    audit: String,
    projects: String,
}

impl RecordQueries {
    fn query(&mut self, tab: &str, query: Option<String>) -> Result<String, String> {
        let kept = match tab {
            "history" => &mut self.history,
            "audit" => &mut self.audit,
            "projects" => &mut self.projects,
            _ => return Err("Unknown record search.".into()),
        };
        if let Some(query) = query {
            if query.chars().count() > 4096 {
                return Err("Record search is too long.".into());
            }
            *kept = query;
        }
        Ok(kept.clone())
    }
}

static RECORD_QUERIES: std::sync::Mutex<RecordQueries> = std::sync::Mutex::new(RecordQueries {
    history: String::new(),
    audit: String::new(),
    projects: String::new(),
});

/// Navigation only, kept until the app exits; no records or permissions are changed.
#[tauri::command]
pub(crate) fn nest_record_query<R: tauri::Runtime>(
    window: tauri::Webview<R>,
    tab: String,
    query: Option<String>,
) -> Result<String, String> {
    if window.label() != NEST {
        return Err("Record searches belong to the Nest.".into());
    }
    RECORD_QUERIES
        .lock()
        .map_err(|e| e.to_string())?
        .query(&tab, query)
}

/// Presentation only; core retains session selection and permission ownership.
#[derive(Clone, Debug, serde::Serialize, serde::Deserialize)]
pub(crate) struct FlockChange {
    pub(crate) owner: String,
    pub(crate) step: u32,
    pub(crate) focused: bool,
}

#[derive(Clone, Debug, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct FlockPlace {
    pub(crate) query: String,
    pub(crate) only_needs: bool,
    #[serde(default)]
    pub(crate) status: Option<String>,
    pub(crate) detail: String,
    #[serde(default)]
    pub(crate) change: Option<FlockChange>,
}

impl FlockPlace {
    fn validate(&self) -> Result<(), String> {
        if self.query.chars().count() > 4096
            || !matches!(
                self.detail.as_str(),
                "session" | "diff" | "activity" | "context" | "zeca"
            )
            || self
                .status
                .as_deref()
                .is_some_and(|s| !matches!(s, "working" | "failed" | "quiet"))
            || self
                .change
                .as_ref()
                .is_some_and(|c| c.owner.is_empty() || c.owner.chars().count() > 4096 || c.step == 0)
        {
            return Err("Invalid flock navigation state.".into());
        }
        Ok(())
    }
}

static FLOCK_PLACE: std::sync::Mutex<Option<FlockPlace>> = std::sync::Mutex::new(None);

#[tauri::command]
pub(crate) fn nest_flock_place<R: tauri::Runtime>(
    window: tauri::Webview<R>,
    place: Option<FlockPlace>,
) -> Result<Option<FlockPlace>, String> {
    if window.label() != NEST {
        return Err("Flock navigation belongs to the Nest.".into());
    }
    if let Some(ref place) = place {
        place.validate()?;
    }
    let mut kept = FLOCK_PLACE.lock().map_err(|e| e.to_string())?;
    if let Some(place) = place {
        *kept = Some(place);
    }
    Ok(kept.clone())
}

#[cfg(test)]
mod tests {
    #[test]
    fn flock_navigation_is_bounded_and_only_accepts_known_details() {
        let mut place = super::FlockPlace {
            query: "\u{754c}".repeat(4096),
            only_needs: true,
            status: None,
            detail: "context".into(),
            change: None,
        };
        assert!(place.validate().is_ok());
        place.query.push('x');
        assert!(place.validate().is_err());
        place.query.clear();
        for detail in ["session", "diff", "activity", "context", "zeca"] {
            place.detail = detail.into();
            assert!(place.validate().is_ok());
        }
        for status in ["working", "failed", "quiet"] {
            place.status = Some(status.into());
            assert!(place.validate().is_ok());
        }
        place.status = Some("unknown".into());
        assert!(place.validate().is_err());
        place.status = None;
        place.detail = "unknown".into();
        assert!(place.validate().is_err());
        place.detail = "diff".into();
        place.change = Some(super::FlockChange {
            owner: "claude:one".into(),
            step: 0,
            focused: true,
        });
        assert!(place.validate().is_err());
        place.change.as_mut().unwrap().step = 1;
        assert!(place.validate().is_ok());
        place.change.as_mut().unwrap().owner = "x".repeat(4097);
        assert!(place.validate().is_err());
        place.change.as_mut().unwrap().owner.clear();
        assert!(place.validate().is_err());
        let old: super::FlockPlace =
            serde_json::from_str(r#"{"query":"Alpha","onlyNeeds":false,"detail":"diff"}"#).unwrap();
        assert!(old.change.is_none());
    }

    #[test]
    fn record_searches_survive_recreation_and_remain_separate_and_bounded() {
        let mut searches = super::RecordQueries::default();
        assert_eq!(searches.query("history", None).unwrap(), "");
        searches.query("history", Some(" Alpha ".into())).unwrap();
        searches.query("audit", Some("git status".into())).unwrap();
        searches.query("projects", Some("feature/login".into())).unwrap();
        assert_eq!(searches.query("history", None).unwrap(), " Alpha ");
        assert_eq!(searches.query("audit", None).unwrap(), "git status");
        assert_eq!(searches.query("projects", None).unwrap(), "feature/login");
        assert!(searches.query("cost", Some("bad".into())).is_err());
        searches.query("history", Some("\u{754c}".repeat(4096))).unwrap();
        assert!(searches.query("history", Some("x".repeat(4097))).is_err());
        assert_eq!(searches.query("history", None).unwrap(), "\u{754c}".repeat(4096));
        searches.query("history", Some(String::new())).unwrap();
        assert_eq!(searches.query("history", None).unwrap(), "");
        assert_eq!(searches.query("audit", None).unwrap(), "git status");
        assert_eq!(searches.query("projects", None).unwrap(), "feature/login");
        assert!(searches.query("projects", Some("x".repeat(4097))).is_err());
        assert_eq!(searches.query("projects", None).unwrap(), "feature/login");
        searches.query("projects", Some(String::new())).unwrap();
        assert_eq!(searches.query("projects", None).unwrap(), "");
        assert_eq!(searches.query("audit", None).unwrap(), "git status");
    }
}
