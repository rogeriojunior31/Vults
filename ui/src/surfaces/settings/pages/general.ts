import { Bridge, type UpdateStatus } from "../../../bridge";
import { el } from "../../../dom";
import { locale, t } from "../../../i18n";
import { labOn } from "../../../labs";
import { openLinksRow } from "../open-links";
import { button, row, toggle, withDefault } from "../pieces";
import { createRestoreDefaults } from "../restore-defaults";
import type { PriceOverride, SettingsPageContext } from "./context";
import { dropdown, segmented } from "./controls";

/** A dollars-per-million field's value: a number from 0 to 100,000, or none when empty. */
function rate(text: string): number | null | undefined {
  if (!text.trim()) return undefined;
  const n = Number(text.replace(",", "."));
  return Number.isFinite(n) && n >= 0 && n <= 100_000 ? n : null;
}

/** Your prices (U7): a model priced like another one, or by your own rates, over the catalog's. */
function priceOverrideRows(ctx: SettingsPageContext): HTMLElement[] {
  const { state } = ctx;
  const describe = (o: PriceOverride) =>
    o.like
      ? t("Priced like {model}", { model: o.like })
      : t("${input} in, ${output} out per million tokens", { input: String(o.input ?? 0), output: String(o.output ?? 0) });
  const rows: HTMLElement[] = Object.entries(state.priceOverrides).map(([model, o]) =>
    row(
      model,
      describe(o),
      button(t("Remove"), async () => {
        await Bridge.setPriceOverride(model, null);
        const { [model]: _gone, ...rest } = state.priceOverrides;
        state.priceOverrides = rest;
        ctx.render();
      }),
    ),
  );
  if (!state.priceDraft) {
    rows.push(
      row(
        t("Your prices"),
        t("Price a model the catalog doesn't know, or differently: like another model, or by your own rates. Usage on this computer uses them."),
        button(t("Add a price"), () => {
          state.priceDraft = { model: "", like: true, target: "", input: "", output: "", cacheRead: "", cacheWrite: "", error: "" };
          ctx.render();
        }),
      ),
    );
    return rows;
  }
  const d = state.priceDraft;
  const field = (label: string, value: string, set: (v: string) => void, wide = false) => {
    const input = el("input", { class: "field" });
    input.value = value;
    input.addEventListener("input", () => set(input.value));
    if (!wide) input.inputMode = "decimal";
    return el("label", { class: `price-field${wide ? " wide" : ""}` }, el("span", { text: label }), input);
  };
  const save = button(
    t("Save price"),
    async () => {
      const model = d.model.trim();
      let price: PriceOverride;
      if (d.like) price = { like: d.target.trim() };
      else {
        const [input, output, cacheRead, cacheWrite] = [d.input, d.output, d.cacheRead, d.cacheWrite].map(rate);
        if (input == null || output == null || cacheRead === null || cacheWrite === null) {
          d.error = t("Give an input and an output price, from 0 to 100,000 dollars per million tokens.");
          ctx.render();
          return;
        }
        price = { input, output, ...(cacheRead !== undefined ? { cacheRead } : {}), ...(cacheWrite !== undefined ? { cacheWrite } : {}) };
      }
      if (!model || (d.like && !price.like)) {
        d.error = t("Name the model, and the model it is priced like.");
        ctx.render();
        return;
      }
      try {
        await Bridge.setPriceOverride(model, price);
        state.priceOverrides = { ...state.priceOverrides, [model]: price };
        state.priceDraft = null;
      } catch {
        d.error = t("Could not save this price. Check the names and the numbers.");
      }
      ctx.render();
    },
    true,
  );
  const kind = segmented<boolean>(
    [
      { value: true, label: t("Like another model") },
      { value: false, label: t("My rates") },
    ],
    d.like,
    async (v) => {
      d.like = v;
      ctx.render();
    },
  );
  rows.push(
    el(
      "div",
      { class: "row price-draft" },
      el("div", { class: "row-title", text: t("Add a price") }),
      el(
        "div",
        { class: "price-fields" },
        field(t("Model, as its agent names it"), d.model, (v) => {
          d.model = v;
        }, true),
        kind,
        ...(d.like
          ? [
              field(t("Priced like (a model in the catalog)"), d.target, (v) => {
                d.target = v;
              }, true),
            ]
          : [
              field(t("Input $/M"), d.input, (v) => {
                d.input = v;
              }),
              field(t("Output $/M"), d.output, (v) => {
                d.output = v;
              }),
              field(t("Cache read $/M"), d.cacheRead, (v) => {
                d.cacheRead = v;
              }),
              field(t("Cache write $/M"), d.cacheWrite, (v) => {
                d.cacheWrite = v;
              }),
            ]),
      ),
      d.error ? el("p", { class: "note error", text: d.error }) : null,
      el("div", { class: "price-acts" }, save, button(t("Cancel"), () => {
        state.priceDraft = null;
        ctx.render();
      })),
    ),
  );
  return rows;
}

function priceCatalogRow(ctx: SettingsPageContext): HTMLElement {
  const { state } = ctx;
  const checked = state.priceStatus?.checkedAt;
  const text = checked == null ? t("No price catalog yet.") : `models.dev · ${t("Prices checked: {time}", { time: new Date(checked * 1000).toLocaleString(locale()) })}`;
  const stateLabel = state.priceStatus?.failed ? t("Price refresh failed.") : state.priceStatus?.stale && checked != null ? t("Cached prices have expired.") : "";
  const refresh = button(state.priceStatus?.updating ? t("Updating prices…") : t("Refresh prices"), () => {
    refresh.disabled = true;
    void Bridge.refreshModelPrices().then(
      (status) => {
        state.priceStatus = status;
        ctx.render();
      },
      () => {
        state.priceStatus = { enabled: state.priceUpdates, checkedAt: checked ?? null, stale: state.priceStatus?.stale ?? true, updating: false, failed: true };
        ctx.render();
      },
    );
  });
  refresh.disabled = !state.priceUpdates || !!state.priceStatus?.updating;
  return row(t("Price catalog"), [text, stateLabel].filter(Boolean).join(" · "), refresh);
}

/** What the last look found, in one sentence. */
function updateState(u: UpdateStatus): string {
  if (u.checking) return t("Looking for a new version…");
  if (u.notice) return t("Vults {version} is available. You have {current}.", { version: u.notice.version, current: u.current ?? "?" });
  if (u.failed) return t("The last look failed. Vults tries again tomorrow, or now with Check now.");
  if (u.checkedAtMs != null) return t("You have the latest version, {current}. Checked {time}.", { current: u.current ?? "?", time: new Date(u.checkedAtMs).toLocaleString(locale()) });
  return t("Not checked yet.");
}

function updatesSection(ctx: SettingsPageContext): HTMLElement[] {
  const { state } = ctx;
  const u = state.update;
  if (!u?.available) return [];
  const check = button(u.checking ? t("Checking…") : t("Check now"), () => {
    check.disabled = true;
    void Bridge.checkUpdateNow().then(
      (status) => {
        state.update = status;
        ctx.render();
      },
      () => {
        if (state.update) state.update = { ...state.update, checking: false, failed: true };
        ctx.render();
      },
    );
  });
  check.disabled = u.checking;
  const controls = el("div", { class: "actions" }, check);
  if (u.notice) controls.append(button(t("Open release page"), () => void Bridge.openUpdatePage().catch(() => {})));
  return [
    el("h2", { class: "settings-group-title", text: t("Updates") }),
    el(
      "section",
      { class: "card rows" },
      row(
        t("Look for new versions"),
        t("Once a day, Vults checks GitHub's public release list for a newer version. Nothing about you is sent; nothing is downloaded or installed."),
        toggle(u.consent.state === "yes", async (on) => {
          state.update = await Bridge.setUpdateChecks(on);
          ctx.render();
        }),
      ),
      row(t("Version"), updateState(u), controls),
    ),
  ];
}

let restoreDefaultsWidget: ReturnType<typeof createRestoreDefaults> | null = null;
function restoreDefaultsControl(ctx: SettingsPageContext): HTMLElement {
  restoreDefaultsWidget ??= createRestoreDefaults({
    current: () => Bridge.appSettings(),
    defaults: () => Bridge.settingsDefaults(),
    apply: (patch) => Bridge.applySettingsPatch(patch),
    onRestored: () => { void ctx.refreshProjects(); },
  });
  return restoreDefaultsWidget.element;
}

export function generalPage(ctx: SettingsPageContext): HTMLElement[] {
  const { state } = ctx;
  return [
    el("h1", { text: t("General") }),
    el("p", { class: "lede", text: t("Startup, where links open, plan usage and the price list Vults uses for cost estimates.") }),
    el("h2", { class: "settings-group-title", text: t("Startup") }),
    el(
      "section",
      { class: "card rows" },
      row(
        t("Start with the desktop"),
        t("Opens Vults when you log in."),
        toggle(withDefault("autostart", state.autostart), async (on) => {
          await Bridge.setAutostart(on);
          state.autostart = on;
        }),
      ),
      row(
        t("Keep the computer awake while agents work"),
        t("It won't suspend while a session or a chat turn runs. The screen still locks."),
        toggle(withDefault("keepAwake", state.keepAwake), async (on) => {
          await Bridge.setKeepAwake(on);
          state.keepAwake = on;
        }),
      ),
      row(
        t("First-run setup"),
        t("Your agents, Zeca and the flock, dictation and connections, one step each."),
        button(t("Run the setup again"), () => void Bridge.openSetup()),
      ),
    ),
    el("h2", { class: "settings-group-title", text: t("Links") }),
    el(
      "section",
      { class: "card rows" },
      openLinksRow(state.openLinks, labOn(state.labs, "preview"), async (to) => {
        await Bridge.setOpenLinks(to);
        state.openLinks = to;
      }),
    ),
    el("h2", { class: "settings-group-title", text: t("Usage and prices") }),
    el(
      "section",
      { class: "card rows" },
      row(
        t("Codex usage"),
        // With WSL distros on, the switch also covers the accounts signed in there: said here,
        // where it is turned on.
        labOn(state.labs, "wsl")
          ? t("Shows your Codex plan's usage. Asks codex every 5 minutes, which reaches OpenAI; the codex of each WSL distro you turned on is asked too, for the account signed in there. Off, nothing is asked.")
          : t("Shows your Codex plan's usage. Asks codex every 5 minutes, which reaches OpenAI. Off, nothing is asked."),
        toggle(withDefault("codexUsage", state.codexUsage), async (on) => {
          await Bridge.setCodexUsage(on);
          state.codexUsage = on;
        }),
      ),
      row(
        t("Antigravity usage"),
        t("Shows your Antigravity plan's usage. Asks agy every few minutes, which reaches Google. Off, nothing is asked."),
        toggle(withDefault("antigravityUsage", state.antigravityUsage), async (on) => {
          await Bridge.setAntigravityUsage(on);
          state.antigravityUsage = on;
        }),
      ),
      row(
        t("Claude usage"),
        labOn(state.labs, "wsl")
          ? t("Reads your Claude plan's usage via Claude Code every 5 minutes, and its banked resets with Claude Code's sign-in, sent only to Anthropic; no prompt sent, nothing spent without your click. The same is read for the Claude Code of each WSL distro you turned on, with the sign-in of that distro's Claude Code. Session reports work when off.")
          : t("Reads your Claude plan's usage via Claude Code every 5 minutes, and its banked resets with Claude Code's sign-in, sent only to Anthropic; no prompt sent, nothing spent without your click. Session reports work when off."),
        toggle(withDefault("claudeUsage", state.claudeUsage), async (on) => {
          await Bridge.setClaudeUsage(on);
          state.claudeUsage = on;
        }),
      ),
      row(
        t("Automatic model prices"),
        t("Checks models.dev every 15 minutes; no session data is sent. Estimates use standard API prices, cached up to 24 hours."),
        toggle(withDefault("priceUpdates", state.priceUpdates), async (on) => {
          await Bridge.setPriceUpdates(on);
          state.priceUpdates = on;
          ctx.render();
        }),
      ),
      priceCatalogRow(ctx),
      row(
        t("Keep usage for"),
        t("How long Usage on this computer keeps the token counts it read from the agents' logs."),
        dropdown<number>(
          [30, 90, 180, 365].map((d) => ({ value: d, label: t("{n} days", { n: d }) })),
          withDefault("usageKeepDays", state.usageKeepDays),
          async (v) => {
            await Bridge.setUsageKeep(v);
            state.usageKeepDays = v;
          },
          (next, saved) =>
            next < saved
              ? { effect: t("Usage older than {n} days is erased within 10 minutes. This can't be undone.", { n: next }), confirm: t("Keep less") }
              : null,
        ),
      ),
      ...priceOverrideRows(ctx),
    ),
    ...updatesSection(ctx),
    el("h2", { class: "settings-group-title", text: t("Defaults") }),
    el(
      "section",
      { class: "card rows" },
      row(
        t("Restore default settings"),
        t("Compare your current settings against a fresh install before restoring."),
        restoreDefaultsControl(ctx),
      ),
    ),
  ];
}
