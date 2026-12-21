// Settings → Chat's models, said as sentences with the choices in them: who Zeca talks through, and
// where new conversations go while a plan is at its limit. The same settings as before (the engine,
// each engine's model for a new conversation, the engine for a plan at its limit), read as one.
import { Bridge, type ChatProvider, type ModelChoice } from "../../../bridge";
import { el } from "../../../dom";
import { CLI_ENGINES, isCliEngine } from "../../../engines";
import { t } from "../../../i18n";
import { labOn } from "../../../labs";
import { overrideBadge, withDefault } from "../pieces";
import type { SettingsPageContext } from "./context";
import { dropdown } from "./controls";

type Cli = keyof typeof CLI_ENGINES;

/** A whole translated sentence with its choices put in where it names them (`{engine}`). */
export function fill(sentence: string, parts: Record<string, HTMLElement>): (string | HTMLElement)[] {
  return sentence.split(/(\{\w+\})/u).filter(Boolean).map(piece => parts[piece.slice(1, -1)] ?? piece);
}

/** A sentence as a settings row: its title stays for the search and screen readers, unseen. */
function sentenceRow(title: string, ...line: (string | HTMLElement | null)[]): HTMLElement {
  const label = el("div", { class: "row-title sr-only", text: title });
  label.id = `settings-sentence-${title.replace(/\W+/gu, "-").toLowerCase()}`;
  for (const part of line) if (part && typeof part !== "string" && part.tagName === "SELECT") {
    part.setAttribute("aria-describedby", label.id);
    part.dataset.setting ??= title;
  }
  return el("div", { class: "row sentence-row" }, label, el("p", { class: "sentence" }, ...line.filter(p => p !== null).map(p => (typeof p === "string" ? document.createTextNode(p) : p))));
}

/** An engine's models and the one a new conversation starts with, read once per engine. */
function engineModels(ctx: SettingsPageContext, engine: Cli): { models: ModelChoice[] | null; model: string | null } {
  const known = ctx.state.newModels[engine];
  if (known) return known;
  ctx.state.newModels[engine] = { models: null, model: null };
  void Promise.all([Bridge.chatModels(engine), Bridge.chatPick(null)]).then(
    ([models, picks]) => { ctx.state.newModels[engine] = { models, model: picks?.[engine]?.model ?? null }; ctx.render(); },
    () => { ctx.state.newModels[engine] = { models: [], model: null }; ctx.render(); },
  );
  return ctx.state.newModels[engine]!;
}

/** The model a new conversation with `engine` starts with; none until its list is read. */
function modelChoice(ctx: SettingsPageContext, engine: Cli, overridden: boolean): HTMLElement | null {
  const { models, model } = engineModels(ctx, engine);
  if (!models?.length) return null;
  // The CLI's default is shown by its name; a vague "Default model" only when it names none.
  const box = dropdown<string | null>(
    [...(models.some(m => m.default) ? [] : [{ value: null, label: t("Default model") }]), ...models.map(m => ({ value: m.id, label: m.label }))],
    model ?? models.find(m => m.default)?.id ?? null,
    async v => {
      await Bridge.setChatPick(null, engine, { model: v, effort: null });
      const known = ctx.state.newModels[engine];
      if (known) known.model = v;
    },
  );
  box.setAttribute("aria-label", t("{engine}'s model", { engine: CLI_ENGINES[engine].name }));
  if (overridden) box.dataset.overridden = "true";
  return box;
}

export function modelSentences(ctx: SettingsPageContext): HTMLElement[] {
  const { state } = ctx;
  const overrides = state.projectOverrides;
  const engine = dropdown<ChatProvider | null>(
    [
      { value: null, label: t("the last engine used") },
      { value: "claude", label: CLI_ENGINES.claude.name },
      { value: "codex", label: CLI_ENGINES.codex.name },
      { value: "api", label: t("an API provider") },
    ],
    withDefault("chatEngine", state.chatEngine),
    async v => { await Bridge.setChatEngine(v); state.chatEngine = v; ctx.render(); },
  );
  engine.setAttribute("aria-label", t("Zeca's engine"));
  const main = isCliEngine(state.chatEngine) ? modelChoice(ctx, state.chatEngine, overrides.model.length > 0) : null;
  const fallback = dropdown<ChatProvider | null>(
    [
      { value: null, label: t("the same engine") },
      { value: "claude", label: CLI_ENGINES.claude.name },
      { value: "codex", label: CLI_ENGINES.codex.name },
      { value: "api", label: t("an API provider") },
    ],
    withDefault("chatFallback", state.chatFallback),
    async v => { await Bridge.setChatFallback(v); state.chatFallback = v; ctx.render(); },
  );
  fallback.setAttribute("aria-label", t("The engine while a plan is at its limit"));
  const spare = isCliEngine(state.chatFallback) ? modelChoice(ctx, state.chatFallback, false) : null;
  const badge = overrideBadge(overrides.engine.length || overrides.model.length
    ? { projects: [...new Set([...overrides.engine, ...overrides.model])], onJump: () => ctx.choosePage("projects") } : undefined);
  return [
    sentenceRow(t("New conversations start with"),
      ...(main ? fill(t("When you talk to Zeca, he uses {engine}, on {model}."), { engine, model: main }) : fill(t("When you talk to Zeca, he uses {engine}."), { engine })),
      badge),
    sentenceRow(t("When a plan is at its limit"),
      ...(spare ? fill(t("If his plan runs out, new conversations go on with {engine}, on {model}, until it resets."), { engine: fallback, model: spare })
        : fill(t("If his plan runs out, new conversations go on with {engine} until it resets."), { engine: fallback }))),
    el("p", { class: "note sentence-note", text: t("A conversation already going never switches. Each specialist uses its own engine and model, chosen in its chat.") }),
    // Settling idle conversations is on Agents → Advanced, beside the engines it releases.
    ...(labOn(state.labs, "resume-after-limit") ? [el("p", { class: "note", text: t("Idle conversations are settled from Agents, under Advanced.") })] : []),
  ];
}
