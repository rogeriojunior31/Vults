import { el } from "../../dom";
import { locale, t } from "../../i18n";
import { connectorMessage } from "../../connectors";
import { button, row } from "./pieces";

type Connection = { baseUrl: string; generation: string };
type Native = { read(): Promise<Connection>; save(base: string, token: string, generation: string, clear: boolean): Promise<Connection> };

/** Retain the form across Settings refreshes; never persist or echo the token. */
export function createGitea(native: Native) {
  const url = el("input", { class: "field" });
  url.type = "url"; url.placeholder = "https://git.example.com/"; url.maxLength = 1024;
  url.dataset.setting = "gitea-url"; url.autocomplete = "off";
  const token = el("input", { class: "field" });
  token.type = "password"; token.maxLength = 4096; token.autocomplete = "new-password";
  token.dataset.setting = "gitea-token"; token.spellcheck = false;
  const status = el("p", { class: "note" }); status.setAttribute("role", "status");
  const setStatus = (text: string, isError = false) => {
    status.textContent = text;
    status.classList.toggle("error", isError);
    status.setAttribute("role", isError ? "alert" : "status");
  };
  let current: Connection | null = null;
  let busy = false, enabled = false, active = false, asked = false;
  const load = async () => {
    if (busy) return;
    token.value = "";
    busy = true; update();
    try { current = await native.read(); url.value = current.baseUrl ?? ""; setStatus(""); }
    catch { setStatus(t("Could not read the Gitea connection."), true); }
    finally { busy = false; update(); }
  };
  const write = async (clear: boolean) => {
    if (busy || enabled || !active || !current) return;
    busy = true;
    const secret = clear ? "" : token.value;
    token.value = ""; setStatus(t("Saving…")); update();
    try {
      current = await native.save(url.value, secret, current.generation, clear);
      url.value = current.baseUrl ?? "";
      setStatus(t("Saved. Turn on Gitea separately to start checking."));
    } catch (error) { setStatus(connectorMessage(String(error)) ?? String(error), true); }
    finally { busy = false; update(); }
  };
  const save = button(t("Save connection"), () => void write(false), true);
  // Removing asks first: the first click arms it and focuses Cancel; the second removes.
  let removing = false;
  const clear = button(t("Remove connection"), () => {
    if (busy || enabled || !active || !current?.generation) return;
    if (!removing) { removing = true; setStatus(t("The Gitea URL and token are removed from this computer.")); update(); cancel.focus(); return; }
    removing = false;
    void write(true);
  });
  clear.classList.add("quiet");
  const cancel = button(t("Cancel"), () => { removing = false; setStatus(""); update(); clear.focus(); });
  const retry = button(t("Reload connection"), () => void load());
  function update() {
    url.disabled = token.disabled = busy || enabled || !current;
    save.disabled = busy || enabled || !current;
    clear.disabled = busy || enabled || !current?.generation;
    retry.disabled = busy || enabled;
    if (busy || enabled || !current?.generation) removing = false;
    cancel.hidden = !removing;
    clear.classList.toggle("danger", removing);
    form.setAttribute("aria-busy", String(busy));
    note.textContent = noteText();
  }
  // "Turn off Gitea to edit" only while it is on: off, the fields are already editable.
  const noteText = () => enabled
    ? t("Turn off Gitea to edit its address or token.")
    : t("Scopes: read:user, read:issue, read:repository, plus read:actions for Actions. Saving doesn't turn it on.");
  const note = el("p", { class: "note" });
  const form = el("div", { class: "gitea-connection" },
    row(t("Gitea base URL"), t("Use HTTPS, including the port and subfolder when needed. Do not append /api/v1."), url),
    row(t("Gitea access token"), t("Stored only in the OS keyring. Leave blank to keep the saved one; a new URL needs a new token."), token),
    note,
    el("div", { class: "head-right" }, save, clear, cancel, retry), status);
  form.addEventListener("keydown", (e) => { if (e.key === "Escape" && removing) { e.stopPropagation(); cancel.click(); } });
  let language = locale();
  function relabel() {
    if (language === locale()) return;
    language = locale();
    save.textContent = t("Save connection"); clear.textContent = t("Remove connection"); cancel.textContent = t("Cancel"); retry.textContent = t("Reload connection");
    const rows = form.querySelectorAll<HTMLElement>(".row");
    rows[0].querySelector<HTMLElement>(".row-title")!.textContent = t("Gitea base URL");
    rows[0].querySelector<HTMLElement>(".row-about")!.textContent = t("Use HTTPS, including the port and subfolder when needed. Do not append /api/v1.");
    rows[1].querySelector<HTMLElement>(".row-title")!.textContent = t("Gitea access token");
    rows[1].querySelector<HTMLElement>(".row-about")!.textContent = t("Stored only in the OS keyring. Leave blank to keep the saved one; a new URL needs a new token.");
    note.textContent = noteText();
  }
  return {
    context(onPage: boolean, on: boolean) {
      relabel();
      active = onPage; enabled = on;
      if (!active) token.value = "";
      update();
      if (active && !asked) { asked = true; void load(); }
    },
    hide() { active = false; token.value = ""; },
    element: form,
  };
}
