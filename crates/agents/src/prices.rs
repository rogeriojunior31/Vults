//! Published API rates, refreshed separately from local telemetry. No embedded price table.
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::BTreeMap;

pub const SOURCE: &str = "https://models.dev/api.json";
pub const MAX_AGE: i64 = 24 * 60 * 60;

#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq)]
pub struct Catalog {
    pub checked_at: i64,
    pub etag: Option<String>,
    pub models: BTreeMap<String, BTreeMap<String, Price>>,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
pub struct Price {
    base: Rate,
    tiers: Vec<(u64, Rate)>,
    /// The model's context window in tokens (`limit.context`), when the catalog says it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    context: Option<u64>,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
struct Rate {
    input: f64,
    output: f64,
    cache_read: Option<f64>,
    cache_write: Option<f64>,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Tokens {
    pub input: u64,
    pub cached: u64,
    pub written: u64,
    pub output: u64,
}

impl Tokens {
    pub fn read(value: &Value) -> Option<Self> {
        let tokens = Self {
            input: value["input_tokens"].as_u64()?,
            output: value["output_tokens"].as_u64()?,
            cached: value["cached_input_tokens"].as_u64().unwrap_or(0),
            written: value["cache_write_input_tokens"].as_u64().unwrap_or(0),
        };
        (tokens.cached.checked_add(tokens.written)? <= tokens.input).then_some(tokens)
    }

    pub fn delta(self, previous: Self) -> Option<Self> {
        Some(Self {
            input: self.input.checked_sub(previous.input)?,
            output: self.output.checked_sub(previous.output)?,
            cached: self.cached.checked_sub(previous.cached)?,
            written: self.written.checked_sub(previous.written)?,
        })
    }
}

impl Rate {
    fn parse(value: &Value, base: Option<&Self>) -> Option<Self> {
        let read = |key: &str, fallback: Option<f64>| match value.get(key) {
            Some(v) => v
                .as_f64()
                .filter(|n| n.is_finite() && (0.0..=100_000.0).contains(n)),
            None => fallback,
        };
        let input = read("input", base.map(|b| b.input))?;
        let output = read("output", base.map(|b| b.output))?;
        // Missing cache rates stay unknown; a cached token must never be priced as free.
        let cache_read = read("cache_read", base.and_then(|b| b.cache_read));
        let cache_write = read("cache_write", base.and_then(|b| b.cache_write));
        Some(Self {
            input,
            output,
            cache_read,
            cache_write,
        })
    }

    fn valid(&self) -> bool {
        [
            Some(self.input),
            Some(self.output),
            self.cache_read,
            self.cache_write,
        ]
        .into_iter()
        .flatten()
        .all(|n| n.is_finite() && (0.0..=100_000.0).contains(&n))
    }
}

impl Catalog {
    pub fn from_models_dev(value: &Value, checked_at: i64, etag: Option<String>) -> Result<Self, String> {
        let mut models = BTreeMap::new();
        for (provider, entry) in value.as_object().ok_or("Invalid price catalog")? {
            let Some(rows) = entry["models"].as_object() else {
                continue;
            };
            let mut prices = BTreeMap::new();
            for (model, row) in rows {
                let cost = &row["cost"];
                let Some(base) = Rate::parse(cost, None) else {
                    continue;
                };
                let mut tiers = Vec::new();
                let mut valid = true;
                if let Some(entries) = cost["tiers"].as_array() {
                    for tier in entries {
                        if tier["tier"]["type"] != "context" {
                            continue;
                        }
                        let (Some(size), Some(rate)) =
                            (tier["tier"]["size"].as_u64(), Rate::parse(tier, Some(&base)))
                        else {
                            valid = false;
                            break;
                        };
                        tiers.push((size, rate));
                    }
                }
                if !valid {
                    continue;
                }
                tiers.sort_by_key(|(size, _)| *size);
                let context = row["limit"]["context"].as_u64().filter(|n| *n > 0);
                prices.insert(model.clone(), Price { base, tiers, context });
            }
            if !prices.is_empty() {
                models.insert(provider.clone(), prices);
            }
        }
        let catalog = Self {
            checked_at,
            etag,
            models,
        };
        if !catalog.valid() {
            return Err("Empty or invalid price catalog".into());
        }
        Ok(catalog)
    }

    pub fn valid(&self) -> bool {
        self.checked_at > 0
            && !self.models.is_empty()
            && self.models.values().all(|models| {
                models
                    .values()
                    .all(|price| price.base.valid() && price.tiers.iter().all(|(_, rate)| rate.valid()))
            })
    }

    pub fn fresh(&self, now: i64) -> bool {
        (0..=MAX_AGE).contains(&(now - self.checked_at))
    }

    /// Resolve only an exact model with one catalog provider; never guess among vendors.
    pub fn provider_for(&self, model: &str) -> Option<&str> {
        let mut matches = self
            .models
            .iter()
            .filter(|(_, models)| models.contains_key(model));
        let (provider, _) = matches.next()?;
        matches.next().is_none().then_some(provider.as_str())
    }

    /// An aggregate has no per-call context sizes. Tiered rates cannot be inferred from it.
    pub fn estimate_total(&self, provider: &str, model: &str, tokens: Tokens) -> Option<f64> {
        self.models
            .get(provider)?
            .get(model)?
            .tiers
            .is_empty()
            .then_some(())?;
        self.estimate(provider, model, tokens, 0)
    }

    /// Current standard API equivalent. A subscription's charge or a negotiated price is separate.
    pub fn estimate(&self, provider: &str, model: &str, tokens: Tokens, context_input: u64) -> Option<f64> {
        let price = self.models.get(provider)?.get(model)?;
        let rate = price
            .tiers
            .iter()
            .rev()
            .find(|(above, _)| context_input > *above)
            .map_or(&price.base, |(_, rate)| rate);
        let fresh = tokens
            .input
            .checked_sub(tokens.cached.checked_add(tokens.written)?)?;
        let cached = if tokens.cached == 0 {
            0.0
        } else {
            tokens.cached as f64 * rate.cache_read?
        };
        let written = if tokens.written == 0 {
            0.0
        } else {
            tokens.written as f64 * rate.cache_write?
        };
        Some(
            (fresh as f64 * rate.input + tokens.output as f64 * rate.output + cached + written) / 1_000_000.0,
        )
    }
}

/// Where a figure came from (U5): what the agent reported, the catalog's prices, or neither.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Source {
    Reported,
    Priced,
    Unpriced,
}

/// A stretch of usage in dollars, split by what it was spent on.
#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Split {
    pub input: f64,
    pub cache_read: f64,
    pub cache_write: f64,
    pub output: f64,
    /// What the cache reads saved against paying them as fresh input.
    pub savings: f64,
    pub source: Source,
}

impl Split {
    pub fn total(&self) -> f64 {
        self.input + self.cache_read + self.cache_write + self.output
    }

    const NONE: Split = Split {
        input: 0.0,
        cache_read: 0.0,
        cache_write: 0.0,
        output: 0.0,
        savings: 0.0,
        source: Source::Unpriced,
    };
}

/// Tokens of a stretch of usage by kind, as the local scan keeps them: `input` is never cached.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Usage {
    pub input: u64,
    pub cache_read: u64,
    pub cache_write_5m: u64,
    pub cache_write_1h: u64,
    pub output: u64,
}

/// A price the user set for one model (U7): priced like another model the catalog knows (an alias),
/// or by their own rates in dollars per million tokens.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Override {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub like: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub input: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub output: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cache_read: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cache_write: Option<f64>,
}

impl Override {
    /// An alias names a model, or the rates hold an input and an output price, each in range.
    pub fn valid(&self) -> bool {
        let rate = |r: Option<f64>| r.is_none_or(|n| n.is_finite() && (0.0..=100_000.0).contains(&n));
        match &self.like {
            Some(m) => {
                !m.trim().is_empty() && m.len() <= 100 && self.input.is_none() && self.output.is_none()
            }
            None => {
                self.input.is_some()
                    && self.output.is_some()
                    && [self.input, self.output, self.cache_read, self.cache_write]
                        .into_iter()
                        .all(rate)
            }
        }
    }
}

/// Where the user's own rates go: a provider of its own, never mistaken for a catalog vendor.
pub const CUSTOM: &str = "custom";

impl Catalog {
    /// The catalog with the user's prices on top (U7): each model with one is priced only by it.
    /// An alias to a model the catalog doesn't know leaves that model as the catalog has it.
    pub fn with_overrides<'a>(
        &self,
        overrides: impl IntoIterator<Item = (&'a str, &'a Override)>,
    ) -> Catalog {
        let mut out = self.clone();
        for (model, o) in overrides {
            if !o.valid() {
                continue;
            }
            let (provider, price) = match &o.like {
                Some(target) => {
                    let Some(provider) = self.provider_for(target) else {
                        continue;
                    };
                    (provider.to_string(), self.models[provider][target].clone())
                }
                None => (
                    CUSTOM.to_string(),
                    Price {
                        base: Rate {
                            input: o.input.unwrap_or(0.0),
                            output: o.output.unwrap_or(0.0),
                            cache_read: o.cache_read,
                            cache_write: o.cache_write,
                        },
                        tiers: Vec::new(),
                        context: None,
                    },
                ),
            };
            for models in out.models.values_mut() {
                models.remove(model);
            }
            out.models.retain(|_, m| !m.is_empty());
            out.models
                .entry(provider)
                .or_default()
                .insert(model.to_string(), price);
        }
        out
    }
}

/// Anthropic prices a one-hour cache write at twice the input rate (the five-minute one is what
/// the catalog calls `cache_write`).
const ONE_HOUR_WRITE: f64 = 2.0;

impl Catalog {
    /// The cost of `usage` with `model` (U5). A cost the agent reported for every reply wins, and
    /// the split is scaled to it. Otherwise the catalog's base rate prices it: an hour's total has
    /// no per-call context, so a context tier is never guessed. A model the catalog doesn't know,
    /// or a kind it has no rate for, is *unpriced*, never free.
    pub fn split(&self, model: &str, usage: Usage, reported: Option<f64>) -> Split {
        self.split_for(None, model, usage, reported)
    }

    /// The catalog lists a vendor's model under many resellers: the agent's own `vendor`
    /// (`anthropic` for Claude Code, `openai` for Codex) prices it when it lists the model; the
    /// user's own rates come first, and without either a single listing is still found.
    /// Whether it holds the models' context windows: one an older Vults cached has none.
    pub fn knows_windows(&self) -> bool {
        self.models
            .values()
            .flat_map(|m| m.values())
            .any(|p| p.context.is_some())
    }

    /// A model's context window, found as [`Self::split_for`] finds its price.
    pub fn context_window(&self, vendor: Option<&str>, model: &str) -> Option<u64> {
        let listed = |p: &str| self.models.get(p).is_some_and(|m| m.contains_key(model));
        let provider = vendor
            .filter(|v| listed(v))
            .or_else(|| self.provider_for(model))?;
        self.models.get(provider)?.get(model)?.context
    }

    pub fn split_for(&self, vendor: Option<&str>, model: &str, usage: Usage, reported: Option<f64>) -> Split {
        let listed = |p: &str| self.models.get(p).is_some_and(|m| m.contains_key(model));
        let provider = if listed(CUSTOM) {
            Some(CUSTOM)
        } else {
            vendor.filter(|v| listed(v)).or_else(|| self.provider_for(model))
        };
        let priced = provider.and_then(|provider| {
            let rate = &self.models.get(provider)?.get(model)?.base;
            let per = |n: u64, r: Option<f64>| {
                if n == 0 {
                    Some(0.0)
                } else {
                    r.map(|r| n as f64 * r / 1_000_000.0)
                }
            };
            let one_hour = if provider == "anthropic" {
                Some(rate.input * ONE_HOUR_WRITE)
            } else {
                rate.cache_write
            };
            Some(Split {
                input: per(usage.input, Some(rate.input))?,
                cache_read: per(usage.cache_read, rate.cache_read)?,
                cache_write: per(usage.cache_write_5m, rate.cache_write)?
                    + per(usage.cache_write_1h, one_hour)?,
                output: per(usage.output, Some(rate.output))?,
                savings: per(
                    usage.cache_read,
                    rate.cache_read.map(|r| (rate.input - r).max(0.0)),
                )?,
                source: Source::Priced,
            })
        });
        match (reported.filter(|r| r.is_finite() && *r > 0.0), priced) {
            (Some(total), Some(p)) if p.total() > 0.0 => {
                let k = total / p.total();
                Split {
                    input: p.input * k,
                    cache_read: p.cache_read * k,
                    cache_write: p.cache_write * k,
                    output: p.output * k,
                    savings: p.savings * k,
                    source: Source::Reported,
                }
            }
            // Reported, but no rates to split it by: all of it is shown as one figure, under output.
            (Some(total), _) => Split {
                output: total,
                source: Source::Reported,
                ..Split::NONE
            },
            (None, Some(p)) => p,
            (None, None) => Split::NONE,
        }
    }
}

#[cfg(test)]
mod split_tests {
    use super::*;
    use serde_json::json;

    fn catalog() -> Catalog {
        let value = json!({
            "anthropic": {"models": {"claude-x": {"cost": {"input": 5, "output": 25, "cache_read": 0.5, "cache_write": 6.25}}}},
            "openai": {"models": {"gpt-y": {"cost": {"input": 2, "output": 8}}}}
        });
        Catalog::from_models_dev(&value, 1, None).unwrap()
    }

    #[test]
    fn usage_is_priced_by_kind_with_the_one_hour_write_and_savings() {
        let s = catalog().split(
            "claude-x",
            Usage {
                input: 1_000_000,
                cache_read: 2_000_000,
                cache_write_5m: 1_000_000,
                cache_write_1h: 1_000_000,
                output: 100_000,
            },
            None,
        );
        assert_eq!(s.source, Source::Priced);
        assert!((s.input - 5.0).abs() < 1e-9);
        assert!((s.cache_read - 1.0).abs() < 1e-9);
        assert!(
            (s.cache_write - (6.25 + 10.0)).abs() < 1e-9,
            "the hour write is twice the input rate"
        );
        assert!((s.output - 2.5).abs() < 1e-9);
        assert!((s.savings - 9.0).abs() < 1e-9);
    }

    #[test]
    fn the_user_s_prices_win_by_alias_or_by_rates() {
        let c = catalog();
        let usage = Usage {
            input: 1_000_000,
            ..Usage::default()
        };
        let like = Override {
            like: Some("claude-x".into()),
            ..Override::default()
        };
        let own = Override {
            input: Some(1.0),
            output: Some(2.0),
            ..Override::default()
        };
        let mine = c.with_overrides([("my-model", &like), ("gpt-y", &own)]);
        assert_eq!(
            mine.split("my-model", usage, None).input,
            5.0,
            "an alias takes the other model's price"
        );
        assert_eq!(
            mine.split("gpt-y", usage, None).input,
            1.0,
            "the user's rate replaces the catalog's"
        );
        assert_eq!(mine.provider_for("gpt-y"), Some(CUSTOM));
        // Without a catalog (prices off), own rates still price; an alias has nothing to copy.
        let bare = Catalog::default().with_overrides([("gpt-y", &own), ("my-model", &like)]);
        assert_eq!(bare.split("gpt-y", usage, None).source, Source::Priced);
        assert_eq!(bare.split("my-model", usage, None).source, Source::Unpriced);
        assert!(
            !Override {
                input: Some(1.0),
                ..Override::default()
            }
            .valid(),
            "rates need an output price too"
        );
        assert!(
            !Override {
                input: Some(-1.0),
                output: Some(1.0),
                ..Override::default()
            }
            .valid()
        );
        assert!(
            !Override {
                like: Some(" ".into()),
                ..Override::default()
            }
            .valid()
        );
    }

    #[test]
    fn the_agent_s_vendor_prices_a_model_many_resellers_list() {
        let value = json!({
            "anthropic": {"models": {"claude-x": {"cost": {"input": 5, "output": 25}}}},
            "reseller": {"models": {"claude-x": {"cost": {"input": 9, "output": 30}}}}
        });
        let c = Catalog::from_models_dev(&value, 1, None).unwrap();
        let usage = Usage {
            input: 1_000_000,
            ..Usage::default()
        };
        assert_eq!(
            c.split("claude-x", usage, None).source,
            Source::Unpriced,
            "no guess among vendors"
        );
        assert_eq!(c.split_for(Some("anthropic"), "claude-x", usage, None).input, 5.0);
        let own = Override {
            input: Some(1.0),
            output: Some(1.0),
            ..Override::default()
        };
        assert_eq!(
            c.with_overrides([("claude-x", &own)])
                .split_for(Some("anthropic"), "claude-x", usage, None)
                .input,
            1.0,
            "your rate first"
        );
    }

    #[test]
    fn a_reported_cost_wins_and_an_unknown_rate_is_never_free() {
        let c = catalog();
        let usage = Usage {
            input: 1_000_000,
            output: 1_000_000,
            ..Usage::default()
        };
        let r = c.split("claude-x", usage, Some(15.0));
        assert_eq!(r.source, Source::Reported);
        assert!(
            (r.total() - 15.0).abs() < 1e-9 && (r.input - 2.5).abs() < 1e-9,
            "the split scales to it"
        );
        // No cache rate for this model: cached tokens leave it unpriced, not cheaper.
        let cached = c.split(
            "gpt-y",
            Usage {
                cache_read: 10,
                ..Usage::default()
            },
            None,
        );
        assert_eq!(cached.source, Source::Unpriced);
        assert_eq!(
            c.split(
                "gpt-y",
                Usage {
                    input: 1_000_000,
                    ..Usage::default()
                },
                None
            )
            .input,
            2.0
        );
        assert_eq!(c.split("unknown", usage, None).source, Source::Unpriced);
        let reported = c.split("unknown", usage, Some(3.0));
        assert_eq!((reported.source, reported.total()), (Source::Reported, 3.0));
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn current_catalog_prices_cache_and_context_tiers_without_guessing_missing_rates() {
        let value = json!({"vendor":{"models":{"unit":{"cost":{"input":2,"output":10,"cache_read":0.1,
            "tiers":[{"tier":{"type":"context","size":1000},"input":4,"output":15,"cache_read":0.2}]}},
            "missing":{"cost":{"input":1}},"invalid":{"cost":{"input":-1,"output":2}}}}});
        let book = Catalog::from_models_dev(&value, 1000, Some("v1".into())).unwrap();
        let tokens = Tokens {
            input: 100,
            cached: 50,
            output: 20,
            ..Default::default()
        };
        assert!((book.estimate("vendor", "unit", tokens, 100).unwrap() - 0.000305).abs() < 1e-12);
        assert!((book.estimate("vendor", "unit", tokens, 1001).unwrap() - 0.00051).abs() < 1e-12);
        assert_eq!(book.estimate("other", "unit", tokens, 100), None);
        assert_eq!(book.estimate("vendor", "missing", tokens, 100), None);
        assert_eq!(book.estimate("vendor", "invalid", tokens, 100), None);
        assert!(book.fresh(1000 + MAX_AGE));
        assert!(!book.fresh(1001 + MAX_AGE));
        assert!(!book.fresh(999));
        let updated = json!({"vendor":{"models":{"unit":{"cost":{"input":3,"output":12,"cache_read":0.2}}}}});
        let updated = Catalog::from_models_dev(&updated, 1100, None).unwrap();
        assert!(
            updated.estimate("vendor", "unit", tokens, 100) > book.estimate("vendor", "unit", tokens, 100)
        );
        let no_cache = Catalog::from_models_dev(
            &json!({"vendor":{"models":{"unit":{"cost":{"input":2,"output":10}}}}}),
            1000,
            None,
        )
        .unwrap();
        assert_eq!(no_cache.estimate("vendor", "unit", tokens, 100), None);
        assert!(Catalog::from_models_dev(&json!({}), 1000, None).is_err());
        assert!(Tokens::read(&json!({"input_tokens":1,"cached_input_tokens":2,"output_tokens":1})).is_none());
    }
}
