//! A session's numbers over its life, for the Flock's chart: cost, context, tokens and steps,
//! sampled as its agent reports them, at most one a minute. Kept in memory only, like the session.

use std::time::{Duration, Instant};

use serde::Serialize;

use crate::Session;

/// Enough points for a line; a full trace halves itself, so a long session keeps its whole span.
pub const CAP: usize = 96;
const EVERY: Duration = Duration::from_secs(60);

#[derive(Serialize, Clone, Debug, PartialEq)]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct Sample {
    /// Seconds since Vults first saw the session (the core reads no wall clock), or, in a
    /// history read back, since the session's first reply.
    #[cfg_attr(test, ts(as = "f64"))]
    pub secs: u64,
    #[cfg_attr(test, ts(optional = nullable))]
    pub cost_usd: Option<f64>,
    #[cfg_attr(test, ts(optional = nullable))]
    pub context_percent: Option<f64>,
    /// Input and output tokens so far (input counts its cached part).
    #[cfg_attr(test, ts(as = "Option<f64>", optional = nullable))]
    pub tokens: Option<u64>,
    pub steps: u32,
}

/// Samples the session after a metrics report; within a minute of the last, it replaces it.
pub(crate) fn record(s: &mut Session, now: Instant) {
    if let Some(mut history) = s.metric_info.history.take() {
        while history.len() > CAP {
            halve(&mut history);
        }
        s.trace = history;
        return;
    }
    let tokens = match (s.metric_info.input_tokens, s.metric_info.output_tokens) {
        (None, None) => None,
        (i, o) => Some(i.unwrap_or(0) + o.unwrap_or(0)),
    };
    if s.cost_usd.is_none() && s.context_percent.is_none() && tokens.is_none() {
        return;
    }
    let secs = now.saturating_duration_since(s.started).as_secs();
    let sample = Sample {
        secs,
        cost_usd: s.cost_usd,
        context_percent: s.context_percent,
        tokens,
        steps: s.step_count,
    };
    // The latest point stays open until a minute after the one before it: reports within it
    // update it rather than add one.
    if let [.., before, last] = s.trace.as_mut_slice()
        && secs.saturating_sub(before.secs) < EVERY.as_secs()
    {
        *last = sample;
        return;
    }
    s.trace.push(sample);
    if s.trace.len() > CAP {
        halve(&mut s.trace);
    }
}

/// Keeps the first point and every other one after it: the span stays, the detail halves.
fn halve(trace: &mut Vec<Sample>) {
    let mut i = 0;
    trace.retain(|_| {
        i += 1;
        i % 2 == 1
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{MachineId, SessionKey};

    fn session(t: Instant) -> Session {
        let key = SessionKey {
            agent: crate::AgentKind::Claude,
            session_id: "a".into(),
            machine: MachineId::local(),
        };
        let mut s = Session::new(key, MachineId::local(), None, t, t);
        s.cost_usd = Some(1.0);
        s
    }

    #[test]
    fn a_report_a_minute_is_one_point_and_a_full_trace_keeps_its_span() {
        let t = Instant::now();
        let mut s = session(t);
        record(&mut s, t);
        record(&mut s, t + Duration::from_secs(5));
        record(&mut s, t + Duration::from_secs(20));
        assert_eq!(s.trace.len(), 2, "the second point follows the latest report");
        assert_eq!(s.trace[1].secs, 20);
        for m in 1..400u64 {
            s.cost_usd = Some(m as f64);
            record(&mut s, t + Duration::from_secs(60 * m));
        }
        assert!(s.trace.len() <= CAP);
        assert_eq!(s.trace[0].secs, 0, "the start stays");
        assert!(s.trace.last().unwrap().secs >= 60 * 390, "and so does the latest");
    }

    #[test]
    fn a_history_read_back_replaces_the_live_trace_whole() {
        let t = Instant::now();
        let mut s = session(t);
        record(&mut s, t);
        let point = |secs| Sample {
            secs,
            cost_usd: Some(secs as f64),
            context_percent: None,
            tokens: None,
            steps: 0,
        };
        s.metric_info.history = Some((0..300).map(point).collect());
        record(&mut s, t + Duration::from_secs(5));
        assert!(s.trace.len() <= CAP && s.metric_info.history.is_none());
        assert_eq!(s.trace[0].secs, 0, "it starts where the session did");
    }

    #[test]
    fn nothing_reported_is_no_point() {
        let t = Instant::now();
        let mut s = session(t);
        s.cost_usd = None;
        record(&mut s, t);
        assert!(s.trace.is_empty());
    }
}
