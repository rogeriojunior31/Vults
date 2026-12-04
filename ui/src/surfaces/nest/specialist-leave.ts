// Leaving a specialist with unsaved changes asks first, as a meeting's transcript does.
import { el } from "../../dom";
import { t } from "../../i18n";

/** Save and leave, Discard and leave, or Continue editing (focused). `save` resolves false on a failure. */
export function askLeave(save: () => Promise<boolean>, discard: () => void, proceed: () => void): void {
  if (document.querySelector(".specialist-leave-dialog[open]")) return;
  const title = el("h2", { text: t("Leave this specialist without saving?") });
  const about = el("p", { text: t("Your changes to this specialist have not been saved. Save them before leaving, discard them, or continue editing.") });
  const error = el("p", { class: "agent-preview-error" });
  error.setAttribute("role", "alert");
  title.id = "specialist-leave-title"; about.id = "specialist-leave-about";
  const saveBtn = el("button", { class: "btn primary", text: t("Save and leave") });
  const discardBtn = el("button", { class: "btn danger", text: t("Discard and leave") });
  const stay = el("button", { class: "btn secondary", text: t("Continue editing") });
  const dialog = el("dialog", { class: "meeting-leave-dialog specialist-leave-dialog" }, title, about, error,
    el("div", { class: "specialist-leave-actions" }, saveBtn, discardBtn, stay));
  dialog.setAttribute("aria-labelledby", title.id); dialog.setAttribute("aria-describedby", about.id);
  const close = () => { dialog.close(); dialog.remove(); };
  dialog.addEventListener("cancel", close);
  stay.addEventListener("click", close);
  discardBtn.addEventListener("click", () => { close(); discard(); proceed(); });
  saveBtn.addEventListener("click", () => {
    for (const b of [saveBtn, discardBtn, stay]) b.disabled = true;
    error.textContent = "";
    void save().then(ok => {
      if (ok) { close(); proceed(); return; }
      for (const b of [saveBtn, discardBtn, stay]) b.disabled = false;
      error.textContent = t("Could not save the profile. Your draft is preserved.");
    });
  });
  document.body.append(dialog);
  dialog.showModal(); stay.focus();
}
