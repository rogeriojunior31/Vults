//! Provenance and cumulative consumption are separate from current context occupancy.
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "kebab-case")]
pub enum TimeKind {
    Execution,
    ModelResponse,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "kebab-case")]
pub enum CostSource {
    Agent,
    AgentEstimate,
    Catalog,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct MetricInfo {
    pub model: Option<String>,
    pub provider: Option<String>,
    pub price_provider: Option<String>,
    pub time_kind: Option<TimeKind>,
    pub cost_source: Option<CostSource>,
    #[cfg_attr(test, ts(as = "Option<f64>"))]
    pub input_tokens: Option<u64>,
    #[cfg_attr(test, ts(as = "Option<f64>"))]
    pub output_tokens: Option<u64>,
    #[cfg_attr(test, ts(as = "Option<f64>"))]
    pub cached_tokens: Option<u64>,
    #[cfg_attr(test, ts(as = "Option<f64>"))]
    pub cache_write_tokens: Option<u64>,
    pub premium_requests: Option<f64>,
    pub service_credits: Option<f64>,
    /// Prompts the user sent in the session, from its transcript.
    pub turns: Option<u32>,
    /// The session's whole history read back from its transcript: it replaces the trace sampled
    /// live, so its chart spans the session from its start, after a restart too.
    #[serde(skip)]
    #[cfg_attr(test, ts(skip))]
    pub history: Option<Vec<crate::trace::Sample>>,
    /// The agent's own title for the session, read with its numbers (Antigravity's summaries);
    /// the reducer takes it, so it is never part of the view.
    #[serde(skip)]
    #[cfg_attr(test, ts(skip))]
    pub title: Option<String>,
    /// The subagent ids the agent's own records list as running (Antigravity): the reducer
    /// reconciles the session's children with them.
    #[serde(skip)]
    #[cfg_attr(test, ts(skip))]
    pub alive: Option<Vec<String>>,
}

impl MetricInfo {
    /// Separate channels may report only one metric; missing metadata never erases another.
    pub fn merge(&mut self, incoming: Self) {
        if incoming.model.is_some() && incoming.model != self.model {
            self.provider = None;
            self.price_provider = None;
        }
        macro_rules! take { ($($f:ident),*) => { $(if incoming.$f.is_some() { self.$f = incoming.$f; })* }; }
        take!(
            model,
            provider,
            price_provider,
            time_kind,
            cost_source,
            input_tokens,
            output_tokens,
            cached_tokens,
            cache_write_tokens,
            premium_requests,
            service_credits,
            turns,
            history
        );
    }
}
