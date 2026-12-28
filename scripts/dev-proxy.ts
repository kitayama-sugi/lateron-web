// Vite config must call loadEnv: .env values are not yet in process.env there.
export function apiProxyTarget(env: Record<string, string | undefined>) {
  const value =
    env.WEB_API_PROXY ?? env.WEBSITE_API_PROXY ?? "http://127.0.0.1:8787";
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("WEB_API_PROXY must be an absolute HTTP(S) origin.");
  }
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    /[\\\s?#]/u.test(value)
  )
    throw new Error(
      "WEB_API_PROXY must be an HTTP(S) origin without credentials, path, query, or fragment.",
    );
  return url.origin;
}

// Map only requests originating at this Vite server, never arbitrary origins.
export function apiProxyOrigin(
  origin: string | undefined,
  host: string | undefined,
  target: string,
) {
  return origin && host && origin === `http://${host}`
    ? new URL(target).origin
    : origin;
}
