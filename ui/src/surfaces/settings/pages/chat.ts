import { Bridge, type ChatAccess, type ChatProvider, type ChatWorkLog, type WebEngine } from "../../../bridge";
import { chatCaps } from "../../../capabilities.gen";
import { el } from "../../../dom";
import { CLI_ENGINES, isCliEngine } from "../../../engines";
import { failure } from "../../../errors";
import { t } from "../../../i18n";
import { icon } from "../../../island/icons";
import { labOn } from "../../../labs";
import { button, confirmed, row, toggle, withDefault } from "../pieces";
import type { SettingsPageContext } from "./context";
import { dropdown, fullAccessConfirm, segmented } from "./controls";

/** The engine and model *New conversation* starts with (T1). The model is the chat's own pick for
 *  that engine, the one its picker saves for its empty folder. */
function newConversationRows(ctx: SettingsPageContext): HTMLElement[] {
  const { state } = ctx;
  const engine: ChatProvider | null = state.chatEngine;
  const shown = isCliEngine(engine) ? engine : null;
  if (shown && state.newModels?.engine !== shown) {
    state.newModels = { engine: shown, models: null, model: null };
    void Promise.all([Bridge.chatModels(shown), Bridge.chatPick(null)]).then(
      ([models, picks]) => {
        if (state.newModels?.engine !== shown) return;
        state.newModels = { engine: shown, models, model: picks[shown]?.model ?? null };
        ctx.render();
      },
      () => {
        if (state.newModels?.engine === shown) {
          state.newModels = { engine: shown, models: [], model: null };
          ctx.render();
        }
      },
    );
  }
  const rows = [
    row(
      t("New conversations start with"),
      t("The engine New conversation uses. One already going never switches."),
      dropdown<ChatProvider | null>(
        [
          { value: null, label: t("The last one used") },
          { value: "claude", label: CLI_ENGINES.claude.name },
          { value: "codex", label: CLI_ENGINES.codex.name },
          { value: "api", label: t("API provider") },
        ],
        withDefault("chatEngine", state.chatEngine),
        async (v) => {
          await Bridge.setChatEngine(v);
          state.chatEngine = v;
          ctx.render();
        },
      ),
      {
        projectOverride: state.projectOverrides.engine.length > 0
          ? { projects: state.projectOverrides.engine, onJump: () => ctx.choosePage("projects") }
          : undefined,
      },
    ),
  ];
  if (shown && state.newModels?.models?.length) {
    const models = state.newModels.models;
    rows.push(
      row(
        t("Its model"),
        t("What a new conversation with {engine} starts with. The chat's model picker changes it too.", { engine: CLI_ENGINES[shown].name }),
        // The CLI's default is shown by its name; a vague "Default model" only when it names none.
        dropdown<string | null>(
          [...(models.some((m) => m.default) ? [] : [{ value: null, label: t("Default model") }]), ...models.map((m) => ({ value: m.id, label: m.label }))],
          state.newModels.model ?? models.find((m) => m.default)?.id ?? null,
          async (v) => {
            await Bridge.setChatPick(null, shown, { model: v, effort: null });
            if (state.newModels) state.newModels.model = v;
          },
        ),
        {
          projectOverride: state.projectOverrides.model.length > 0
            ? { projects: state.projectOverrides.model, onJump: () => ctx.choosePage("projects") }
            : undefined,
        },
      ),
    );
  }
  return rows;
}

/** Zeca's web: off until turned on, an engine, its key or address. */
function webRows(ctx: SettingsPageContext): HTMLElement[] {
  const { state } = ctx;
  if (!state.web) return [];
  const w = state.web;
  const said = (text: string, error = false) => {
    state.webMessage = { text, error };
    void ctx.refreshApi();
  };
  const rows: HTMLElement[] = [
    row(
      t("Web for Zeca"),
      t("API chat can search through your engine and open pages. Up to 200 requests a day, logged locally."),
      toggle(w.on, async (on) => {
        await Bridge.setWeb(on);
        w.on = on;
      }),
      t("Each search or page read is a request to your engine or the page's site: at most 200 a day, all logged locally. A separate model with no tools reads each page; Zeca gets only its answer, and search snippets marked untrusted."),
    ),
  ];
  const engine = document.createElement("select");
  engine.className = "field select";
  for (const [id, label] of [
    ["brave", "Brave Search"],
    ["tavily", "Tavily"],
    ["searxng", "SearXNG"],
  ] as [WebEngine, string][]) {
    engine.append(new Option(label, id, false, id === w.engine));
  }
  engine.addEventListener("change", () => {
    state.webMessage = null;
    void Bridge.setWebEngine(engine.value as WebEngine)
      .then(() => ctx.refreshApi())
      .catch((e) => {
        state.webMessage = { text: failure(t("Could not change the search engine."), e), error: true };
        void ctx.refreshApi();
      });
  });
  // Off, nothing searches: the engine and its key wait for the switch that uses them.
  const lock = w.on ? {} : { lockedReason: t("Turn on Web for Zeca to choose its engine and key."), unlockedBy: t("Web for Zeca") };
  rows.push(row(t("Search engine"), t("Where searches go. SearXNG is one you run yourself."), engine, lock));
  if (w.engine === "searxng") {
    const input = document.createElement("input");
    input.className = "field";
    input.placeholder = "https://search.example.com";
    input.value = w.searxngUrl ?? "";
    input.spellcheck = false;
    let saving = false;
    const saveBtn = button(t("Save"), () => void save(), true);
    const syncBtn = () => {
      saveBtn.disabled = saving || !input.value.trim();
    };
    syncBtn();
    input.addEventListener("input", syncBtn);
    const save = () => {
      if (saving || !input.value.trim()) return;
      saving = true;
      syncBtn();
      return Bridge.setSearxngUrl(input.value.trim())
        .then(() => said(t("Saved.")))
        .catch((e) => said(failure(t("Could not save the address."), e), true))
        .finally(() => {
          saving = false;
          syncBtn();
        });
    };
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") void save();
    });
    rows.push(row(t("Your SearXNG"), t("Its address; it must answer in JSON (format=json)."), el("div", { class: "inline" }, input, saveBtn), lock));
  } else if (w.hasKey) {
    rows.push(
      row(
        t("Search key"),
        t("Saved in the system keyring."),
        confirmed(t("Remove"), t("Removes the key from the keyring. Web search stops until you save a new one."), t("Remove key"), () =>
          Bridge.clearWebKey(w.engine)
            .then(() => said(t("Key removed from the keyring.")))
            .catch((e) => said(failure(t("Could not remove the key."), e), true)),
        ),
      ),
    );
  } else {
    const input = document.createElement("input");
    input.type = "password";
    input.className = "field";
    input.placeholder = t("Paste the key");
    input.autocomplete = "off";
    input.spellcheck = false;
    let saving = false;
    const saveBtn = button(t("Save"), () => void save(), true);
    const syncBtn = () => {
      saveBtn.disabled = saving || !input.value.trim();
    };
    syncBtn();
    input.addEventListener("input", syncBtn);
    const save = () => {
      if (saving || !input.value.trim()) return;
      saving = true;
      syncBtn();
      return Bridge.setWebKey(w.engine, input.value.trim())
        .then(() => said(t("Saved.")))
        .catch((e) => said(failure(t("Could not save the key."), e), true))
        .finally(() => {
          saving = false;
          syncBtn();
        });
    };
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") void save();
    });
    rows.push(row(t("Search key"), t("Kept in the system keyring and sent only to that engine."), el("div", { class: "inline" }, input, saveBtn), lock));
  }
  if (state.webMessage) rows.push(el("div", { class: "row" }, el("p", { class: `note${state.webMessage.error ? " error" : " ok"}`, text: state.webMessage.text })));
  return rows;
}

export function chatPage(ctx: SettingsPageContext): HTMLElement[] {
  const { state } = ctx;
  return [
    el("h1", { text: t("Chat") }),
    ...(state.zeca
      ? []
      : [el("div", { class: "inline" }, el("p", { class: "note", text: t("Chat and voice need Zeca. Turn him on in Zeca.") }), button(t("Zeca"), () => ctx.choosePage("zeca")))]),
    el("p", {
      class: "lede",
      text: t("How Zeca's conversations start and run."),
    }),
    el("h2", { class: "settings-group-title", text: t("New conversations") }),
    el(
      "section",
      { class: "card rows" },
      ...newConversationRows(ctx),
    ),
    el("h2", { class: "settings-group-title", text: t("When a plan runs out") }),
    el(
      "section",
      { class: "card rows" },
      row(
        t("When a plan is at its limit"),
        t("New conversations start with this engine until the plan resets. One already going never switches."),
        dropdown<ChatProvider | null>(
          [
            { value: null, label: t("Keep the chosen engine") },
            { value: "claude", label: CLI_ENGINES.claude.name },
            { value: "codex", label: CLI_ENGINES.codex.name },
            { value: "api", label: t("API provider") },
          ],
          withDefault("chatFallback", state.chatFallback),
          async (v) => {
            await Bridge.setChatFallback(v);
            state.chatFallback = v;
          },
        ),
      ),
      // Settling idle conversations is on Agents → Advanced, beside the engines it releases.
      ...(labOn(state.labs, "resume-after-limit") ? [el("p", { class: "note", text: t("Idle conversations are settled from Agents, under Advanced.") })] : []),
    ),
    el("h2", { class: "settings-group-title", text: t("In a conversation") }),
    el(
      "section",
      { class: "card rows" },
      row(
        t("Name conversations with a model"),
        t("Claude's smallest model names each Claude Code conversation after its first reply."),
        toggle(withDefault("chatTitles", state.chatTitles), async (on) => {
          await Bridge.setChatTitles(on);
          state.chatTitles = on;
        }),
        t("It reads the first message and the reply. Off, a conversation keeps its first message as its title."),
      ),
      row(
        t("Work log"),
        t("How tool calls and activity appear in Chat."),
        dropdown<ChatWorkLog>(
          [
            { value: "all", label: t("All steps") },
            { value: "hide-succeeded", label: t("Hide succeeded") },
            { value: "errors", label: t("Errors only") },
            { value: "zen", label: t("Zen") },
          ],
          withDefault("chatWorkLog", state.chatWorkLog),
          async (v) => {
            await Bridge.setChatWorkLog(v);
            state.chatWorkLog = v;
          },
        ),
        t("All steps: shows every step, folded once a turn finishes. Hide succeeded: hides finished steps that succeeded, keeping running and failed steps visible. Errors only: shows failed steps and denials only. Zen: hides the work log, leaving replies and active decision cards."),
      ),
    ),
    el("h2", { class: "settings-group-title", text: t("Setup") }),
    el(
      "section",
      { class: "card rows" },
      row(
        t("Your Claude Code and Codex setup"),
        t("Use your CLI instructions, skills and tools. Changes apply to the next conversation."),
        toggle(withDefault("nativeChat", state.nativeChat), async (on) => {
          await Bridge.setNativeChat(on);
          state.nativeChat = on;
        }),
        t("The chat reads your CLI setup: CLAUDE.md, skills, MCP servers, hooks and allow rules, plus project settings in folders you trust in Claude Code. Cards still ask for what your rules don't allow."),
        {
          projectOverride: state.projectOverrides.instructions.length > 0
            ? { projects: state.projectOverrides.instructions, onJump: () => ctx.choosePage("projects") }
            : undefined,
        },
      ),
    ),
  ];
}

/** Settings → Web: Zeca's web search, its engine and key. */
export function webPage(ctx: SettingsPageContext): HTMLElement[] {
  const { state } = ctx;
  return [
    el("h1", { text: t("Web") }),
    el("p", { class: "lede", text: t("Zeca searches and reads the web through the engine you choose, only when you turn it on.") }),
    state.web ? el("section", { class: "card rows" }, ...webRows(ctx)) : el("p", { class: "note", text: t("Reading the web settings…") }),
  ];
}

/** Who answers Zeca's cards: the chat's access, its full-access confirm and what each choice means.
 *  Settings → Approvals, with the policies it may lean on. */
export function accessRows(ctx: SettingsPageContext): HTMLElement[] {
  const { state } = ctx;
  return [
    row(
      t("Who answers Zeca's cards"),
      t("Choose who approves commands and edits. Every answer is audited."),
      segmented<ChatAccess>(
        [
          { value: "ask", label: t("Asks first"), icon: "inbox" },
          { value: "accept-edits", label: t("Accept edits"), icon: "pencil" },
          { value: "policies", label: t("Your policies"), icon: "list" },
          { value: "full", label: t("Full access"), icon: "zap" },
        ],
        state.chatAccess,
        async (v) => {
          await Bridge.setChatAccess(v);
          state.chatAccess = v;
          state.askingFull = false;
          state.accessNote = null;
          ctx.render();
        },
        // Full access is asked first, below, with what it stops asking; nothing is saved by this click.
        (v) => {
          if (v !== "full") return true;
          state.askingFull = true;
          state.accessNote = null;
          ctx.render();
          document.querySelector<HTMLElement>(".access-confirm .btn")?.focus();
          return false;
        },
      ),
      t("Asks first: a card for every command or edit. Accept edits: safe edits in the project run without asking on supported engines. Your policies: your accepted policies answer, the rest asks. Full access: everything runs; only what a policy denies is refused."),
      {
        reset: {
          field: "chatAccess",
          current: state.chatAccess,
          defaultLabel: t("Asks first"),
          apply: async () => {
            await Bridge.applySettingsPatch({ field: "chatAccess", value: "ask" });
            state.chatAccess = "ask";
            state.askingFull = false;
            state.accessNote = null;
            ctx.render();
          },
        },
      },
    ),
    // What full access or engine clamping does sits right under its control, not under the next row.
    ...(state.chatAccess === "accept-edits" && !chatCaps(state.chatEngine ?? "claude").acceptEdits
      ? [el("p", { class: "note", text: t("{engine} does not support Accept edits; edits ask first.", { engine: state.chatEngine ?? "claude" }) })]
      : []),
    ...(state.askingFull && state.chatAccess !== "full"
      ? [fullAccessConfirm(ctx, t("Full access runs commands, edits and network requests without asking, destructive ones too. Add deny lines to a policy for what must never run."))]
      : state.chatAccess === "full"
        ? [
            el(
              "div",
              { class: "note warn with-icon access-warning" },
              icon("warning", 14, 2),
              el("span", { text: t("Full access runs commands, edits and network requests without asking, destructive ones too. Add deny lines to a policy for what must never run.") }),
            ),
          ]
        : []),
    ...(state.accessNote ? [el("p", { class: "note error", text: state.accessNote })] : []),
  ];
}
