export function resolveWebsiteOrigin(
  value: string | undefined,
  development = false,
) {
  const origin =
    value ?? (development ? "http://localhost:3000" : "https://lateron.app");
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    throw new Error("VITE_WEBSITE_ORIGIN must be an HTTPS origin");
  }
  const local =
    development && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (
    /[\s\\?#\p{Cc}]/u.test(origin) ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    (url.protocol !== "https:" && !(local && url.protocol === "http:"))
  )
    throw new Error(
      "VITE_WEBSITE_ORIGIN must be an HTTPS origin without credentials, path, query or fragment",
    );
  return url.origin;
}
