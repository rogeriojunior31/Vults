// A specialist's model and effort in a conversation already going: its engine, brief and
// session stay; the next turn runs with what is applied here, as in Zeca's chat.
import { el } from "../dom";
import { t } from "../i18n";
import { REFERENCE_ERRORS } from "./types";

export interface PickForm {
  model: string | null;
  effort: string | null;
  /** What the engine runs with no model named, for the placeholder. */
  defaultModel: string | null;
  /** Effort values and their labels, English for `t`. */
  efforts: Record<string, string>;
  /** Rejects with the reason it was not applied; the form says it and stays open. */
  apply: (model: string | null, effort: string | null) => Promise<void>;
}

export function specialistPickForm(p: PickForm): HTMLFormElement {
  const form = el("form", { class: "specialist-choice" });
  const model = el("input"); model.dataset.choice = "specialist:model"; model.type = "text"; model.maxLength = 100;
  model.value = p.model ?? ""; model.setAttribute("aria-label", t("Model"));
  model.placeholder = p.defaultModel ?? t("Use the executor default");
  const effort = el("select"); effort.dataset.choice = "specialist:effort";
  effort.setAttribute("aria-label", t("Effort"));
  for (const [value, label] of [["", t("Default effort")], ...Object.entries(p.efforts).map(([v, l]) => [v, t(l)])]) {
    const option = el("option", { text: label }); option.value = value; effort.append(option);
  }
  effort.value = p.effort ?? "";
  const apply = el("button", { class: "menu-item specialist-choice-apply", text: t("Apply to the next message") });
  apply.dataset.choice = "specialist:apply"; apply.type = "submit";
  const error = el("p", { class: "specialist-choice-error" }); error.setAttribute("role", "alert"); error.hidden = true;
  form.append(el("strong", { text: t("Model and effort") }),
    el("div", { class: "specialist-choice-fields" },
      el("label", {}, el("span", { text: t("Model") }), model),
      el("label", {}, el("span", { text: t("Effort") }), effort)),
    el("p", { class: "menu-hint", text: t("The conversation goes on with the same engine and instructions.") }), apply, error);
  form.addEventListener("submit", event => {
    event.preventDefault();
    for (const c of [model, effort, apply]) c.disabled = true;
    apply.textContent = t("Saving…"); error.hidden = true;
    p.apply(model.value.trim() || null, effort.value || null).catch(reason => {
      for (const c of [model, effort, apply]) c.disabled = false;
      apply.textContent = t("Apply to the next message");
      error.textContent = REFERENCE_ERRORS.has(String(reason)) ? t(String(reason)) : t("Could not update this conversation. Your previous choice is still active.");
      error.hidden = false;
    });
  });
  return form;
}
