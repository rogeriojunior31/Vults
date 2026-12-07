// The API providers on Settings → Agents: their items in the one list, and the chosen one's detail.
// Looking at a provider never changes anything; *Use for the API chat* is the one step that does.
import { brandMark } from "../../../brands";
import { Bridge, type ApiProvider } from "../../../bridge";
import { el } from "../../../dom";
import { failure } from "../../../errors";
import { t } from "../../../i18n";
import type { PaneGroup } from "../../../pane";
import { modelsTable } from "../models-table";
import { button, confirmed, row } from "../pieces";
import { apiSummary, dot } from "../provider-status";
import type { SettingsPageContext } from "./context";
import { badge } from "./controls";

/** An API provider's id in the shared list, apart from the agents'. */
export const apiItem = (id: string) => `api:${id}`;

export function apiGroups(ctx: SettingsPageContext): PaneGroup[] {
  const { state } = ctx;
  const item = (x: ApiProvider) => {
    const s = apiSummary(x);
    return { id: apiItem(x.id), mark: brandMark(x.id, x.label, 18), name: x.label, line: s.headline, dot: dot(s.dot), setting: `provider:${x.id}` };
  };
  return [
    { label: t("API, with your key"), items: state.apiProviders.filter((x) => !x.local).map(item) },
    { label: t("API, on this computer"), items: state.apiProviders.filter((x) => x.local).map(item) },
  ];
}

/** The key: saved (Remove), missing (a field), or not needed for a local server. */
function keyRow(p: ApiProvider, done: (text: string, error?: boolean) => void): [string, string, HTMLElement] {
  if (p.local) {
    return [t("Key"), t("None needed: it runs on this machine and nothing leaves it."), badge(t("Local"), "ok")];
  }
  if (p.hasKey) {
    return [
      t("{provider} API key", { provider: p.label }),
      t("Saved in the system keyring."),
      confirmed(t("Remove"), t("Removes the key from the keyring. This provider stops until you save a new one."), t("Remove key"), () =>
        Bridge.apiKeyClear(p.id)
          .then(() => done(t("Key removed from the keyring.")))
          .catch((e) => done(failure(t("Could not remove the key."), e), true)),
      ),
    ];
  }
  const input = document.createElement("input");
  input.type = "password";
  input.className = "field";
  input.placeholder = p.keyHint ? `${p.keyHint}…` : t("Paste the key");
  input.autocomplete = "off";
  input.spellcheck = false;
  let saving = false;
  const saveBtn = button(t("Save"), () => save(), true);
  const syncBtn = () => {
    saveBtn.disabled = saving || !input.value.trim();
  };
  syncBtn();
  input.addEventListener("input", syncBtn);
  const save = () => {
    if (saving || !input.value.trim()) return;
    saving = true;
    syncBtn();
    Bridge.apiKeySet(p.id, input.value.trim())
      .then(() => done(t("Saved. Choose the API in the chat to use it.")))
      .catch((e) => done(failure(t("Could not save the key."), e), true))
      .finally(() => {
        saving = false;
        syncBtn();
      });
  };
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") save();
  });
  return [
    t("{provider} API key", { provider: p.label }),
    t("Kept in the system keyring, never in a file. Usage is billed to your account there."),
    el("div", { class: "inline" }, input, saveBtn),
  ];
}

async function loadModels(ctx: SettingsPageContext, id: string): Promise<void> {
  const { state } = ctx;
  if (state.apiLoading.has(id)) return;
  state.apiLoading.add(id);
  try {
    state.apiModels.set(id, { models: await Bridge.apiModels(id) });
  } catch (e) {
    state.apiModels.set(id, { error: String(e) });
  }
  state.apiLoading.delete(id);
  if (state.page === "chat" || state.page === "agents") ctx.render();
}

/** The model, from the provider's live list once it can be asked: one radio per model. */
function modelRow(ctx: SettingsPageContext, p: ApiProvider): [string, string, HTMLElement, HTMLElement?] {
  const { state } = ctx;
  const list = state.apiModels.get(p.id);
  if (!p.local && !p.hasKey) return [t("Model"), t("Listed live from the provider once a key is saved."), badge(t("No key"), "off")];
  if (list === undefined) {
    void loadModels(ctx, p.id);
    return [t("Model"), t("Asking {provider} for its models…", { provider: p.label }), badge(t("Loading"), "warn")];
  }
  if ("error" in list) {
    return [t("Model"), list.error, button(t("Try again"), () => void loadModels(ctx, p.id))];
  }
  // None saved: the API chat runs the provider's default, so that is the one marked.
  const using = p.model || p.defaultModel;
  const choices = using && !list.models.includes(using) ? [using, ...list.models] : list.models;
  const listed = t("Listed live from {provider}: {n} models.", { provider: p.label, n: list.models.length });
  const missing = p.model && !list.models.includes(p.model) ? ` ${t("{model} is no longer listed.", { model: p.model })}` : "";
  const table = modelsTable({
    engine: `api:${p.id}`,
    def: null,
    models: choices.map((m) => ({ id: m, label: m })),
    choose: {
      selected: using || null,
      set: async (id) => {
        await Bridge.apiModelSet(p.id, id);
        await ctx.refreshApi();
      },
    },
  });
  const none = using ? "" : ` ${t("No model chosen yet: choose one below to use this provider.")}`;
  return [t("Model"), `${listed}${missing}${none}`, using ? el("span") : badge(t("Choose a model"), "warn"), table];
}

/** Whether the API chat uses this provider; choosing it is a click here, never a move in the list. */
function useRow(ctx: SettingsPageContext, p: ApiProvider): HTMLElement {
  const { state } = ctx;
  if (p.id === state.apiSelected) return badge(t("In use for the API chat"), "ok");
  const use = button(t("Use for the API chat"), () => {
    use.disabled = true;
    Bridge.apiProviderSet(p.id).then(
      () => {
        state.apiMessage = null;
        void ctx.refreshApi();
      },
      (e) => {
        state.apiMessage = { text: failure(t("Could not change the provider."), e), error: true };
        ctx.render();
      },
    );
  });
  return use;
}

export function apiDetail(ctx: SettingsPageContext, id: string): HTMLElement[] {
  const { state } = ctx;
  const p = state.apiProviders.find((x) => apiItem(x.id) === id);
  if (!p) return [el("p", { class: "note", text: t("Choose a provider from the list.") })];
  const message = state.apiMessage ? el("p", { class: `note${state.apiMessage.error ? " error" : " ok"}`, text: state.apiMessage.text }) : null;
  const done = (text: string, error = false) => {
    state.apiMessage = { text, error };
    void ctx.refreshApi();
  };
  const summary = apiSummary(p);
  const model = modelRow(ctx, p);
  return [
    el(
      "div",
      { class: "provider-detail-head detail-head" },
      el("div", { class: "provider-detail-name" }, brandMark(p.id, p.label, 20), el("span", { text: p.label }), dot(summary.dot)),
      useRow(ctx, p),
    ),
    el("h3", { class: "detail-section", text: t("Setup") }),
    el("div", { class: "rows" }, row(...keyRow(p, done)), row(...(model.slice(0, 3) as [string, string, HTMLElement]))),
    ...(model[3] ? [model[3]] : []),
    ...(message ? [message] : []),
    el("p", {
      class: "note",
      text: t("The API chat can't run commands or edit files. It reads files you drop and, when needed, what the island shows, and sends it to the provider. Keys stay in the system keyring and go only to their provider."),
    }),
  ];
}
