//! Antigravity (`agy acp`) interactive questions (`interaction_*` and `elicitation/create`).

use std::collections::HashSet;

use serde_json::{Map, Value, json};
use vults_agents::driver::{Answer, Ask, Sink};

use crate::acp_agy;
use crate::drivers::Stop;
use crate::{full, target};

const CHOICE_PREFIXES: &[&str] = &["I chose:", "Elegí:", "Escolhi:", "我选择了："]; // check-english:allow (the translated reply prefixes the UI sends)
const PLACEHOLDERS: &[&str] = &[
    "question",
    "interaction",
    "ask",
    "askuserquestion",
    "ask_question",
];

#[derive(Debug, Clone, PartialEq)]
pub(crate) struct ElicitationQuestion {
    pub key: String,
    pub other_key: Option<String>,
    pub prompt: String,
    /// `(display_label, schema_value)` pairs.
    pub options: Vec<(String, String)>,
    pub is_array: bool,
    pub required: bool,
    pub default: Option<Value>,
}

#[derive(Debug, Clone, PartialEq)]
pub(crate) struct ElicitationSchema {
    pub questions: Vec<ElicitationQuestion>,
}

/// Returns `true` when an ACP `toolCallId` represents an Antigravity `interaction_*` question.
pub(crate) fn is_interaction_question(tool_call_id: &str) -> bool {
    tool_call_id.starts_with("interaction_")
}

fn non_empty(v: &Value) -> Option<String> {
    v.as_str()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
}

fn strip_choice_prefix(words: &str) -> &str {
    let trimmed = words.trim();
    CHOICE_PREFIXES
        .iter()
        .find_map(|p| trimmed.strip_prefix(p).map(str::trim))
        .unwrap_or(trimmed)
}

fn content_text(call: &Value) -> Option<String> {
    let joined = call["content"]
        .as_array()?
        .iter()
        .filter_map(|c| {
            c.get("content")
                .and_then(|inner| non_empty(&inner["text"]))
                .or_else(|| non_empty(&c["text"]))
        })
        .collect::<Vec<_>>()
        .join("\n");
    (!joined.trim().is_empty()).then_some(joined)
}

/// Converts an Antigravity `interaction_*` `session/request_permission` payload into a Vults
/// [`Ask`] question card and `(option_label, option_id)` pairs.
pub(crate) fn interaction_question_ask(params: &Value) -> Option<(Ask, Vec<(String, String)>)> {
    let call = &params["toolCall"];
    let id = non_empty(&call["toolCallId"]).filter(|s| is_interaction_question(s))?;
    let options: Vec<(String, String)> = params["options"]
        .as_array()?
        .iter()
        .filter_map(|o| {
            let option_id = non_empty(&o["optionId"])?;
            let label = non_empty(&o["name"])
                .or_else(|| non_empty(&o["label"]))
                .unwrap_or_else(|| option_id.clone());
            Some((label, option_id))
        })
        .collect();
    if options.is_empty() {
        return None;
    }
    let raw = &call["rawInput"];
    let title = non_empty(&call["title"]);
    let specific = title
        .as_ref()
        .filter(|t| !PLACEHOLDERS.iter().any(|p| t.eq_ignore_ascii_case(p)))
        .cloned();
    let question = ["question", "prompt", "message", "text"]
        .iter()
        .find_map(|k| non_empty(&raw[*k]))
        .or(specific)
        .or_else(|| content_text(call))
        .or(title)
        .or_else(|| {
            ["question", "message", "title"]
                .iter()
                .find_map(|k| non_empty(&params[*k]))
        })?;
    let opt_json: Vec<Value> = options
        .iter()
        .map(|(label, _)| json!({ "label": label }))
        .collect();
    let ask = Ask {
        id,
        tool: vults_protocol::QUESTION_TOOL.to_string(),
        target: target(vults_protocol::QUESTION_TOOL, &question),
        full: full(&question),
        input: json!({ "questions": [{ "question": question, "options": opt_json }] }),
    };
    Some((ask, options))
}

fn match_option<'a>(options: &'a [(String, String)], reply: &str) -> Option<&'a (String, String)> {
    let needle = reply.trim();
    if needle.is_empty() {
        return None;
    }
    options
        .iter()
        .find(|(l, v)| l.trim() == needle || v.trim() == needle)
        .or_else(|| {
            options
                .iter()
                .find(|(l, v)| l.trim().eq_ignore_ascii_case(needle) || v.trim().eq_ignore_ascii_case(needle))
        })
        .or_else(|| {
            needle
                .parse::<usize>()
                .ok()?
                .checked_sub(1)
                .and_then(|i| options.get(i))
        })
}

/// Maps the human's [`Answer`] for an `interaction_*` question to an ACP permission outcome.
pub(crate) fn interaction_question_outcome(options: &[(String, String)], answer: Option<&Answer>) -> Value {
    let selected = match answer {
        None | Some(Answer::Deny) => None,
        Some(Answer::Allow | Answer::AllowInConversation | Answer::AllowAcceptingEdits) => {
            options.first().map(|(_, id)| id.as_str())
        }
        Some(Answer::Reply(words)) => {
            match_option(options, strip_choice_prefix(words)).map(|(_, id)| id.as_str())
        }
    };
    match selected {
        Some(option_id) => json!({ "outcome": { "outcome": "selected", "optionId": option_id } }),
        None => json!({ "outcome": { "outcome": "cancelled" } }),
    }
}

fn parse_q_index(key: &str) -> Option<usize> {
    let rest = key.strip_prefix('q')?;
    (!rest.is_empty() && rest.bytes().all(|b| b.is_ascii_digit()))
        .then(|| rest.parse::<usize>().ok())
        .flatten()
}

fn schema_options(prop: &Value) -> Vec<(String, String)> {
    if let Some(items) = prop["oneOf"]
        .as_array()
        .or_else(|| prop["items"]["oneOf"].as_array())
    {
        return items
            .iter()
            .filter_map(|o| {
                let value = non_empty(&o["const"]).or_else(|| non_empty(&o["title"]))?;
                Some((non_empty(&o["title"]).unwrap_or_else(|| value.clone()), value))
            })
            .collect();
    }
    prop["enum"]
        .as_array()
        .or_else(|| prop["items"]["enum"].as_array())
        .into_iter()
        .flatten()
        .filter_map(|v| non_empty(v).map(|s| (s.clone(), s)))
        .collect()
}

/// Parses an Antigravity ACP `elicitation/create` request (`ask_question` JSON Schema with
/// `q0`/`q0_other`, `q1`/`q1_other`, etc.) into a Vults [`Ask`] card and [`ElicitationSchema`].
pub(crate) fn elicitation_question_ask(params: &Value) -> Option<(Ask, ElicitationSchema)> {
    if params["mode"].as_str() == Some("url") {
        return None;
    }
    let schema = params.get("requestedSchema").filter(|v| v.is_object())?;
    let props = schema["properties"].as_object()?;
    let required: HashSet<&str> = schema["required"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
        .collect();
    let mut q_keys: Vec<(usize, String)> = props
        .keys()
        .filter_map(|k| parse_q_index(k).map(|i| (i, k.clone())))
        .collect();
    q_keys.sort_by(|a, b| a.0.cmp(&b.0).then_with(|| a.1.cmp(&b.1)));
    let keys: Vec<String> = if !q_keys.is_empty() {
        q_keys.into_iter().map(|(_, k)| k).collect()
    } else {
        props
            .keys()
            .filter(|k| k.strip_suffix("_other").is_none_or(|b| !props.contains_key(b)))
            .cloned()
            .collect()
    };
    if keys.is_empty() {
        return None;
    }
    let single = keys.len() == 1;
    let message = non_empty(&params["message"]);
    let questions: Vec<ElicitationQuestion> = keys
        .into_iter()
        .map(|key| {
            let prop = &props[&key];
            let other = format!("{key}_other");
            let prompt = non_empty(&prop["title"])
                .or_else(|| non_empty(&prop["description"]))
                .or_else(|| single.then(|| message.clone()).flatten())
                .unwrap_or_else(|| key.clone());
            ElicitationQuestion {
                other_key: props.contains_key(&other).then_some(other),
                prompt,
                options: schema_options(prop),
                is_array: prop["type"].as_str() == Some("array"),
                required: required.contains(key.as_str()),
                default: (!prop["default"].is_null()).then(|| prop["default"].clone()),
                key,
            }
        })
        .collect();
    let first = &questions[0].prompt;
    let q_json: Vec<Value> = questions
        .iter()
        .map(|q| {
            let opts: Vec<Value> = q
                .options
                .iter()
                .map(|(label, _)| json!({ "label": label }))
                .collect();
            json!({ "question": q.prompt, "options": opts })
        })
        .collect();
    let ask = Ask {
        id: non_empty(&params["elicitationId"]).unwrap_or_else(|| "elicitation".to_string()),
        tool: vults_protocol::QUESTION_TOOL.to_string(),
        target: target(vults_protocol::QUESTION_TOOL, first),
        full: full(first),
        input: json!({ "questions": q_json }),
    };
    Some((ask, ElicitationSchema { questions }))
}

fn insert_answer(content: &mut Map<String, Value>, q: &ElicitationQuestion, raw_reply: &str) {
    let reply = raw_reply.trim();
    if reply.is_empty() {
        return;
    }
    let val = |s: &str| if q.is_array { json!([s]) } else { json!(s) };
    if let Some((_, schema_value)) = match_option(&q.options, reply) {
        content.insert(q.key.clone(), val(schema_value));
    } else if let Some(other_key) = &q.other_key {
        content.insert(other_key.clone(), json!(reply));
        if let Some((_, other_val)) = q
            .options
            .iter()
            .find(|(l, v)| l.eq_ignore_ascii_case("other") || v.eq_ignore_ascii_case("other"))
        {
            content.insert(q.key.clone(), val(other_val));
        }
    } else {
        content.insert(q.key.clone(), val(reply));
    }
}

impl ElicitationSchema {
    /// Formats a human [`Answer`] (or `None` when cancelled/interrupted) as an ACP `elicitation/create` response.
    pub(crate) fn response(&self, answer: Option<&Answer>) -> Value {
        let Some(answer) = answer else {
            return json!({ "action": "cancel" });
        };
        match answer {
            Answer::Deny => json!({ "action": "decline" }),
            Answer::Allow | Answer::AllowInConversation | Answer::AllowAcceptingEdits => {
                let mut content = Map::new();
                for q in &self.questions {
                    if let Some(default) = &q.default {
                        content.insert(q.key.clone(), default.clone());
                    } else if let Some((_, value)) = q.options.first() {
                        content.insert(
                            q.key.clone(),
                            if q.is_array { json!([value]) } else { json!(value) },
                        );
                    }
                }
                if self
                    .questions
                    .iter()
                    .any(|q| q.required && !content.contains_key(&q.key))
                {
                    json!({ "action": "cancel" })
                } else {
                    json!({ "action": "accept", "content": Value::Object(content) })
                }
            }
            Answer::Reply(words) => {
                let trimmed = words.trim();
                if trimmed.is_empty() {
                    return json!({ "action": "decline" });
                }
                let mut content = Map::new();
                if self.questions.len() == 1 {
                    insert_answer(&mut content, &self.questions[0], strip_choice_prefix(trimmed));
                } else {
                    let lines: Vec<&str> = trimmed.lines().map(str::trim).filter(|l| !l.is_empty()).collect();
                    let mut matched = false;
                    for q in &self.questions {
                        if let Some(rest) = lines.iter().find_map(|l| {
                            l.strip_prefix(&q.prompt)
                                .map(|r| r.trim_start_matches([':', ' ']).trim())
                                .filter(|r| !r.is_empty())
                        }) {
                            matched = true;
                            insert_answer(&mut content, q, rest);
                        }
                    }
                    if !matched && lines.len() == self.questions.len() {
                        for (q, line) in self.questions.iter().zip(lines) {
                            insert_answer(&mut content, q, strip_choice_prefix(line));
                        }
                    } else if !matched {
                        insert_answer(&mut content, &self.questions[0], strip_choice_prefix(trimmed));
                    }
                }
                json!({ "action": "accept", "content": Value::Object(content) })
            }
        }
    }
}

async fn ask_with_stop(stop: &Stop, sink: &dyn Sink, ask: Ask) -> Option<Answer> {
    tokio::select! {
        biased;
        () = stop.wait() => None,
        answer = sink.ask(ask) => Some(answer),
    }
}

pub(crate) async fn handle_interaction_question(
    agent_name: &str,
    params: &Value,
    stopping: bool,
    stop: &Stop,
    sink: &dyn Sink,
) -> Option<Value> {
    if !acp_agy::is_antigravity(agent_name) {
        return None;
    }
    let (ask, options) = interaction_question_ask(params)?;
    if stopping {
        return Some(json!({ "outcome": { "outcome": "cancelled" } }));
    }
    let chosen = ask_with_stop(stop, sink, ask).await;
    Some(interaction_question_outcome(
        &options,
        (!stop.pressed()).then_some(chosen).flatten().as_ref(),
    ))
}

pub(crate) async fn handle_elicitation_request(
    agent_name: &str,
    method: &str,
    params: &Value,
    stopping: bool,
    stop: &Stop,
    sink: &dyn Sink,
) -> Option<Value> {
    if !acp_agy::is_antigravity(agent_name) || method != "elicitation/create" {
        return None;
    }
    if stopping {
        return Some(json!({ "action": "cancel" }));
    }
    let (ask, schema) = elicitation_question_ask(params)?;
    let chosen = ask_with_stop(stop, sink, ask).await;
    Some(schema.response((!stop.pressed()).then_some(chosen).flatten().as_ref()))
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]
    use super::*;

    #[test]
    fn interaction_question_parses_round_trips_and_cancels() {
        assert!(is_interaction_question("interaction_abc"));
        assert!(!is_interaction_question("call_abc"));
        let params = json!({
            "sessionId": "ses_1",
            "toolCall": { "toolCallId": "interaction_42", "title": "Which database?", "kind": "other" },
            "options": [
                { "optionId": "opt_pg", "name": "Postgres", "kind": "allow_once" },
                { "optionId": "opt_sq", "name": "SQLite", "kind": "allow_once" }
            ]
        });
        let (ask, options) = interaction_question_ask(&params).unwrap();
        assert_eq!(ask.tool, vults_protocol::QUESTION_TOOL);
        assert_eq!(ask.input["questions"][0]["question"], "Which database?");
        assert_eq!(
            ask.input["questions"][0]["options"],
            json!([{ "label": "Postgres" }, { "label": "SQLite" }])
        );
        assert_eq!(
            interaction_question_outcome(&options, Some(&Answer::Reply("I chose: SQLite".into()))),
            json!({ "outcome": { "outcome": "selected", "optionId": "opt_sq" } })
        );
        assert_eq!(
            interaction_question_outcome(&options, Some(&Answer::Reply("Elegí: Postgres".into()))), // check-english:allow
            json!({ "outcome": { "outcome": "selected", "optionId": "opt_pg" } })
        );
        assert_eq!(
            interaction_question_outcome(&options, Some(&Answer::Deny)),
            json!({ "outcome": { "outcome": "cancelled" } })
        );
        assert_eq!(
            interaction_question_outcome(&options, Some(&Answer::Reply("other".into()))),
            json!({ "outcome": { "outcome": "cancelled" } })
        );
        assert_eq!(
            interaction_question_outcome(&options, None),
            json!({ "outcome": { "outcome": "cancelled" } })
        );
    }

    #[test]
    fn elicitation_question_parses_q_schema_and_formats_accept_decline() {
        let params = json!({
            "elicitationId": "el_1",
            "requestedSchema": {
                "type": "object",
                "properties": {
                    "q1": { "type": "string", "title": "Enable metrics?" },
                    "q0": {
                        "type": "string",
                        "title": "Which framework?",
                        "oneOf": [{ "const": "axum", "title": "Axum" }, { "const": "other", "title": "Other" }]
                    },
                    "q0_other": { "type": "string", "title": "Other framework" }
                },
                "required": ["q0"]
            }
        });
        let (ask, schema) = elicitation_question_ask(&params).unwrap();
        assert_eq!(ask.tool, vults_protocol::QUESTION_TOOL);
        assert_eq!(ask.input["questions"][0]["question"], "Which framework?");
        assert_eq!(ask.input["questions"][1]["question"], "Enable metrics?");
        assert_eq!(
            schema.response(Some(&Answer::Reply(
                "Which framework? Axum\nEnable metrics? Yes please".into()
            ))),
            json!({ "action": "accept", "content": { "q0": "axum", "q1": "Yes please" } })
        );
        let single = json!({
            "requestedSchema": {
                "type": "object",
                "properties": {
                    "q0": { "type": "string", "title": "Framework?", "enum": ["Axum", "Other"] },
                    "q0_other": { "type": "string" }
                },
                "required": ["q0"]
            }
        });
        let (_, single_schema) = elicitation_question_ask(&single).unwrap();
        assert_eq!(
            single_schema.response(Some(&Answer::Reply("Rocket".into()))),
            json!({ "action": "accept", "content": { "q0": "Other", "q0_other": "Rocket" } })
        );
        assert_eq!(
            single_schema.response(Some(&Answer::Deny)),
            json!({ "action": "decline" })
        );
        assert_eq!(single_schema.response(None), json!({ "action": "cancel" }));
    }
}
