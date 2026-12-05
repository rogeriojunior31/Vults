import { Bridge, type ChatAccess, type ChatProvider, type ChatWorkLog, type WebEngine } from "../../../bridge";
import { chatCaps } from "../../../capabilities.gen";
import { el } from "../../../dom";
import { CLI_ENGINES, isCliEngine } from "../../../engines";
import { failure } from "../../../errors";
import { t } from "../../../i18n";
import { icon } from "../../../island/icons";
import { labOn } from "../../../labs";
import { button, confirmed, row, toggle, withDefault } from "../pieces";
import { routinesSection } from "../routines";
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
          { value: "claude", label: "Claude Code" },
          { value: "codex", label: "Codex" },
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
  rows.push(
    row(
      t("Name conversations with a model"),
      t("After a Claude Code conversation's first reply, Claude's smallest model reads its first message and reply and names it. Off, a conversation keeps its first message as its title."),
      toggle(withDefault("chatTitles", state.chatTitles), async (on) => {
        await Bridge.setChatTitles(on);
        state.chatTitles = on;
      }),
    ),
  );
  // Settling idle conversations comes with its Lab (T7): off, nothing is released.
  if (labOn(state.labs, "resume-after-limit")) {
    const days = (n: number) => (n === 1 ? t("After 1 day") : t("After {n} days", { n }));
    rows.push(
      row(
        t("Settle idle conversations"),
        t("A conversation left this long releases its engine's process. Nothing is deleted: your next message there resumes it."),
        dropdown<number | null>(
          [{ value: null, label: t("Never") }, ...[1, 3, 7, 14, 30].map((n) => ({ value: n, label: days(n) }))],
          state.chatSettleDays,
          async (v) => {
            await Bridge.setChatSettleDays(v);
            state.chatSettleDays = v;
          },
        ),
      ),
    );
  }
  return rows;
}

/** Scheduled tasks (Lab): the gate's switch for their runs, and the minimal list (S10 comes later). */
function scheduledRows(ctx: SettingsPageContext): HTMLElement[] {
  const { state } = ctx;
  state.routinesList ??= routinesSection({
    list: Bridge.routinesList,
    add: Bridge.routineAdd,
    enable: Bridge.routineEnable,
    runNow: Bridge.routineRunNow,
    remove: Bridge.routineDelete,
  });
  return [
    el("h2", { class: "settings-group-title", text: t("Scheduled tasks") }),
    el(
      "section",
      { class: "card rows" },
      row(
        t("Scheduled runs"),
        t("Let scheduled tasks start on their own. Each run calls its specialist's engine on your behalf, at most 48 runs a day, each kept in the local trace."),
        toggle(withDefault("routines", state.routinesSwitch), async (on) => {
          await Bridge.setRoutines(on);
          state.routinesSwitch = on;
          state.routinesList?.reload();
        }),
        t("A run answers only what your policies cover, never with full access unless you chose it for that task. Anything else waits for you as a card, and a card nobody answers in time stops the run. Run now works with this off."),
      ),
      state.routinesList,
    ),
  ];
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
  rows.push(row(t("Search engine"), t("Where searches go. SearXNG is one you run yourself."), engine));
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
    rows.push(row(t("Your SearXNG"), t("Its address; it must answer in JSON (format=json)."), el("div", { class: "inline" }, input, saveBtn)));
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
    rows.push(row(t("Search key"), t("Kept in the system keyring and sent only to that engine."), el("div", { class: "inline" }, input, saveBtn)));
  }
  if (state.webMessage) rows.push(el("div", { class: "row" }, el("p", { class: `note${state.webMessage.error ? " error" : " ok"}`, text: state.webMessage.text })));
  return rows;
}

export function chatPage(ctx: SettingsPageContext): HTMLElement[] {
  const { state } = ctx;
  return [
    el("h1", { text: t("Chat & voice") }),
    ...(state.zeca
      ? []
      : [el("div", { class: "inline" }, el("p", { class: "note", text: t("Chat and voice need Zeca. Turn him on in Zeca.") }), button(t("Zeca"), () => ctx.choosePage("zeca")))]),
    el("p", {
      class: "lede",
      text: t("How Zeca's chat asks, searches the web and listens. Its agents and providers are in Agents."),
    }),
    el("h2", { class: "settings-group-title", text: t("Conversations") }),
    el(
      "section",
      { class: "card rows" },
      ...newConversationRows(ctx),
      row(
        t("Who answers Zeca's cards"),
        t("Choose who approves commands and edits. Every answer is audited."),
        segmented<ChatAccess>(
          [
            { value: "ask", label: t("Asks first") },
            { value: "accept-edits", label: t("Accept edits") },
            { value: "policies", label: t("Your policies") },
            { value: "full", label: t("Full access") },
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
                button(t("Edit policies"), () => ctx.choosePage("approvals")),
              ),
            ]
          : []),
      ...(state.accessNote ? [el("p", { class: "note error", text: state.accessNote })] : []),
      row(
        t("When a plan is at its limit"),
        t("New conversations start with this engine until the plan resets. One already going never switches."),
        dropdown<ChatProvider | null>(
          [
            { value: null, label: t("Keep the chosen engine") },
            { value: "claude", label: "Claude Code" },
            { value: "codex", label: "Codex" },
            { value: "api", label: t("API provider") },
          ],
          withDefault("chatFallback", state.chatFallback),
          async (v) => {
            await Bridge.setChatFallback(v);
            state.chatFallback = v;
          },
        ),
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
    ...(labOn(state.labs, "scheduled-tasks") ? scheduledRows(ctx) : []),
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
    ...(state.web ? [el("h2", { class: "settings-group-title", text: t("Web") }), el("section", { class: "card rows" }, ...webRows(ctx))] : []),
    el("h2", { class: "settings-group-title", text: t("Voice") }),
    el(
      "section",
      { class: "card rows" },
      row(
        t("Voice model and language"),
        t("Dictation and Chat share one local model and spoken language. Manage both in Settings > Dictation > Voice input."),
        button(t("Dictation settings"), () => ctx.chooseDictation("voice")),
      ),
    ),
  ];
}
