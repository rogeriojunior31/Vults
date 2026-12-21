// The one suggestion a specialist's empty chat offers: its template's task, or a request to
// introduce itself. It goes in the box; nothing is sent until the user sends it.
import { t } from "../i18n";

export const TRY_ID = "try";

export const specialistOffer = (sample?: string) => ({ id: TRY_ID, text: sample ? t("Try a sample task") : t("Ask it to introduce itself") });

export const specialistDraft = (sample?: string): string => sample ? t(sample)
  : t("Introduce yourself in a few lines: what you do, how you work, and which pinned skills you follow and when.");
