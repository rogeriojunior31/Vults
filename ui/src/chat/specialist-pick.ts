// A specialist's engine, model and effort in a conversation already going, as in Zeca's chat: the
// same model and effort go on in the same session; another engine goes on from what was said.
import type { AgentDefaults, AgentProvider } from "../bridge";
import { el } from "../dom";
import { t } from "../i18n";
import { REFERENCE_ERRORS } from "./types";

export interface PickForm {
  /** The running executor: claude, codex or antigravity. */
  executor: string;
  /** The API providers the user set up, offered when the conversation has no project. */
  providers: AgentProvider[];
  model: string | null;
  effort: string | null;
  /** What the engine runs with no model named, for the placeholder. */
  defaultModel: string | null;
  /** Effort values and their labels, English for `t`. */
  efforts: Record<string, string>;
  /** Each rejects with the reason it was not applied; the form says it and stays open. */
  apply: (model: string | null, effort: string | null) => Promise<void>;
  switchTo: (executor: AgentDefaults) => Promise<void>;
}

const defaultsOf = (value: string): AgentDefaults => value.startsWith("api:")
  ? { executor: "api", provider: value.slice(4), model: null }
  : { executor: value === "codex" || value === "antigravity" ? value : "claude", model: null, effort: null };

export function specialistPickForm(p: PickForm): HTMLFormElement {
  const form = el("form", { class: "specialist-choice" });
  const executor = el("select"); executor.dataset.choice = "specialist:executor"; executor.setAttribute("aria-label", t("Executor"));
  for (const [value, label] of [["claude", "Claude Code"], ["codex", "Codex"], ["antigravity", "Antigravity"], ...p.providers.map(a => [`api:${a.id}`, a.label])]) {
    const option = el("option", { text: label }); option.value = value; executor.append(option);
  }
  executor.value = p.executor;
  const model = el("input"); model.dataset.choice = "specialist:model"; model.type = "text"; model.maxLength = 100;
  model.value = p.model ?? ""; model.setAttribute("aria-label", t("Model"));
  model.placeholder = p.defaultModel ?? t("Use the executor default");
  const effort = el("select"); effort.dataset.choice = "specialist:effort";
  effort.setAttribute("aria-label", t("Effort"));
  for (const [value, label] of [["", t("Default effort")], ...Object.entries(p.efforts).map(([v, l]) => [v, t(l)])]) {
    const option = el("option", { text: label }); option.value = value; effort.append(option);
  }
  effort.value = p.effort ?? "";
  const hint = el("p", { class: "menu-hint" });
  const apply = el("button", { class: "menu-item specialist-choice-apply" });
  apply.dataset.choice = "specialist:apply"; apply.type = "submit";
  const error = el("p", { class: "specialist-choice-error" }); error.setAttribute("role", "alert"); error.hidden = true;
  const switching = () => executor.value !== p.executor;
  const paint = () => {
    // Another engine starts with its own default model: the fields wait for its first turn.
    model.disabled = effort.disabled = switching();
    hint.textContent = switching()
      ? t("The new engine starts with its default model, from what was said so far.")
      : t("The conversation goes on with the same engine and instructions.");
    apply.textContent = switching() ? t("Switch the engine") : t("Apply to the next message");
  };
  executor.addEventListener("change", paint);
  paint();
  form.append(el("strong", { text: t("Engine, model and effort") }),
    el("div", { class: "specialist-choice-fields" },
      el("label", {}, el("span", { text: t("Executor") }), executor),
      el("label", {}, el("span", { text: t("Model") }), model),
      el("label", {}, el("span", { text: t("Effort") }), effort)),
    hint, apply, error);
  form.addEventListener("submit", event => {
    event.preventDefault();
    const controls = [executor, model, effort, apply];
    for (const c of controls) c.disabled = true;
    apply.textContent = t("Saving…"); error.hidden = true;
    const done = switching() ? p.switchTo(defaultsOf(executor.value)) : p.apply(model.value.trim() || null, effort.value || null);
    done.catch(reason => {
      executor.disabled = apply.disabled = false; paint();
      error.textContent = REFERENCE_ERRORS.has(String(reason)) ? t(String(reason)) : t("Could not update this conversation. Your previous choice is still active.");
      error.hidden = false;
    });
  });
  return form;
}
