//! Nest navigation state: record search queries and Flock selection presentation.

use crate::NEST;

#[derive(Default)]
pub(crate) struct RecordQueries {
    history: String,
    audit: String,
    projects: String,
}

impl RecordQueries {
    pub(crate) fn query(&mut self, tab: &str, query: Option<String>) -> Result<String, String> {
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
    pub(crate) fn validate(&self) -> Result<(), String> {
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
