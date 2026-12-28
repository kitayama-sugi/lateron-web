import { localizeHref } from "./i18n";
import { resolveWebsiteOrigin } from "./site-origin";

export function websiteUrl(path: "/" | "/terms" | "/privacy" | "/pricing") {
  const origin = resolveWebsiteOrigin(
    import.meta.env?.VITE_WEBSITE_ORIGIN,
    Boolean(import.meta.env?.DEV),
  );
  return new URL(localizeHref(path), origin).href;
}
