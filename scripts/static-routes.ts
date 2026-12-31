// Shared by prerendering and the static deployment artifact check.
export const WEB_LOCALES = ["zh", "en"] as const;
export const WEB_ROUTES = [
  "/",
  "/checkout",
  "/login",
  "/preview",
  "/extension-authorize",
  "/register",
  "/forgot-password",
  "/account",
] as const;

export const PRERENDER_PAGES = [
  ...WEB_ROUTES.map((path) => ({ path })),
  ...WEB_LOCALES.flatMap((locale) =>
    WEB_ROUTES.map((route) => ({
      path: route === "/" ? `/${locale}` : `/${locale}${route}`,
    })),
  ),
];
