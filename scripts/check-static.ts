// After `bun run build`: verify the artifact served by Caddy, not dist/server.
import { join, resolve, sep } from "node:path";
import { PRERENDER_PAGES } from "./static-routes";

const root = resolve(import.meta.dir, "../dist/client");
const assets = new Set<string>();
for (const { path } of PRERENDER_PAGES) {
  const file = join(root, path.slice(1), "index.html");
  if (!(await Bun.file(file).exists())) {
    throw new Error(`Missing prerendered route: ${path} (${file})`);
  }
  const html = await Bun.file(file).text();
  if (!/<html[\s>]/i.test(html) || !/<script[\s>]/i.test(html)) {
    throw new Error(`Not a hydrated HTML page: ${path}`);
  }
  let hasBundle = false;
  for (const match of html.matchAll(/(?:src|href)=["'](\/[^"']+)["']/g)) {
    const pathname = new URL(match[1]!, "https://app.lateron.app").pathname;
    if (!pathname.startsWith("/assets/") && !pathname.startsWith("/images/")) continue;
    if (pathname.startsWith("/assets/")) hasBundle = true;
    assets.add(pathname);
  }
  if (!hasBundle) throw new Error(`Missing client assets in route: ${path}`);
}
for (const path of assets) {
  const file = resolve(root, `.${path}`);
  if (!file.startsWith(root + sep) || !(await Bun.file(file).exists())) {
    throw new Error(`Missing static resource: ${path}`);
  }
}
console.log(`Static artifact OK: ${PRERENDER_PAGES.length} routes, ${assets.size} linked resources. Deploy ${root}/ only.`);
