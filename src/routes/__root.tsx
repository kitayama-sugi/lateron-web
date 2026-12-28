import { QueryClientProvider } from "@tanstack/react-query";
import {
  createRootRouteWithContext,
  HeadContent,
  Outlet,
  Scripts,
} from "@tanstack/react-router";
import type { QueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { sessionRevision, subscribeSession } from "../features/auth/session";
import { isRetiredPrivateQuery } from "../features/auth/queryCache";
import { getHtmlLang, LOCALE_REDIRECT_SCRIPT } from "../lib/i18n";
import {
  getThemePreference,
  LIGHT_THEME_COLOR,
  THEME_INIT_SCRIPT,
} from "../lib/theme";
import * as m from "../paraglide/messages.js";

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()(
  {
    head: () => {
      return {
        meta: [
          { charSet: "utf-8" },
          {
            name: "viewport",
            content: "width=device-width, initial-scale=1, viewport-fit=cover",
          },
          { title: m.library_title() },
          { name: "robots", content: "noindex, nofollow" },
          { name: "referrer", content: "no-referrer" },
          { name: "theme-color", content: LIGHT_THEME_COLOR },
        ],
        links: [
          {
            rel: "icon",
            type: "image/svg+xml",
            href: "/images/lateron-mark.svg",
          },
          { rel: "alternate icon", href: "/images/lateron-mark.png" },
          {
            rel: "apple-touch-icon",
            href: "/images/lateron-app-icon.png",
          },
        ],
        scripts: [
          { children: LOCALE_REDIRECT_SCRIPT },
          { children: THEME_INIT_SCRIPT },
        ],
      };
    },
    component: Root,
  },
);

function Root() {
  const { queryClient } = Route.useRouteContext();
  const lang = getHtmlLang();
  useEffect(() => {
    let revision = sessionRevision();
    return subscribeSession(() => {
      if (revision === sessionRevision()) return;
      revision = sessionRevision();
      // Also retire inactive snapshots after a login change in another tab.
      queryClient.removeQueries({
        predicate: (query) => isRetiredPrivateQuery(query, revision),
      });
    });
  }, [queryClient]);
  useEffect(() => {
    getThemePreference();
    document.documentElement.lang = lang;
  }, [lang]);
  return (
    <html lang={lang} suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body>
        <QueryClientProvider client={queryClient}>
          <Outlet />
        </QueryClientProvider>
        <Scripts />
      </body>
    </html>
  );
}
