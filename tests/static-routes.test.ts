import { expect, test } from "bun:test";
import { PRERENDER_PAGES, WEB_LOCALES, WEB_ROUTES } from "../scripts/static-routes";

test("every web route is prerendered for direct navigation in each configured locale", async () => {
  const root = new URL("../", import.meta.url);
  const routes: string[] = [];
  for await (const file of new Bun.Glob("src/routes/**/*.tsx").scan({ cwd: root.pathname })) {
    const source = await Bun.file(new URL(file, root)).text();
    for (const match of source.matchAll(/createFileRoute\("([^"\n]+)"\)/g)) {
      routes.push(match[1]!);
    }
  }
  expect([...WEB_ROUTES].sort()).toEqual(routes.sort());
  const settings = await Bun.file(new URL("project.inlang/settings.json", root)).json();
  expect([...WEB_LOCALES].sort()).toEqual([...settings.locales].sort());
  const pages = PRERENDER_PAGES.map(({ path }) => path);
  expect(new Set(pages).size).toBe(pages.length);
  for (const route of WEB_ROUTES) {
    expect(pages).toContain(route);
    for (const locale of WEB_LOCALES) {
      expect(pages).toContain(`/${locale}${route === "/" ? "" : route}`);
    }
  }
});
