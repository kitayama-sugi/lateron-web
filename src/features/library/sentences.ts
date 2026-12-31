import type { LibrarySentence } from "./types";

function parseSentenceSource(sourceUrl: string): URL | undefined {
  try {
    if (!sourceUrl.startsWith("https://")) return undefined;
    const url = new URL(sourceUrl);
    return url.protocol === "https:" && !url.username && !url.password
      ? url
      : undefined;
  } catch {
    return undefined;
  }
}

export function sentencePlaybackUrl(
  sourceUrl: string,
  startMs: number,
): string | undefined {
  if (!Number.isSafeInteger(startMs) || startMs < 0) return undefined;
  const url = parseSentenceSource(sourceUrl);
  if (!url || url.port) return undefined;

  let target: URL;
  if (
    ["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be"].includes(
      url.hostname,
    )
  ) {
    const videoId =
      url.hostname === "youtu.be"
        ? url.pathname.slice(1)
        : url.pathname === "/watch"
          ? url.searchParams.get("v")
          : url.pathname.match(/^\/(?:shorts|live|embed)\/([\w-]+)\/?$/)?.[1];
    if (!videoId || !/^[\w-]+$/.test(videoId)) return undefined;
    target = new URL("https://www.youtube.com/watch");
    target.searchParams.set("v", videoId);
  } else if (
    ["bilibili.com", "www.bilibili.com", "m.bilibili.com"].includes(
      url.hostname,
    )
  ) {
    if (
      !/^\/(?:video\/(?:BV[A-Za-z0-9]+|av\d+)|bangumi\/play\/(?:ep|ss)\d+)\/?$/i.test(
        url.pathname,
      )
    )
      return undefined;
    target = new URL(url.pathname, "https://www.bilibili.com");
    const part = url.searchParams.get("p");
    if (part !== null) {
      if (!/^[1-9]\d*$/.test(part) || !Number.isSafeInteger(Number(part)))
        return undefined;
      target.searchParams.set("p", part);
    }
  } else {
    return undefined;
  }
  target.searchParams.set("t", String(Math.floor(startMs / 1000)));
  target.hash = `lateron-cue=${startMs}`;
  return target.href;
}

export function isSentence(value: unknown): value is LibrarySentence {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return (
    typeof row.id === "string" &&
    /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(row.id) &&
    typeof row.startMs === "number" &&
    Number.isSafeInteger(row.startMs) &&
    row.startMs >= 0 &&
    typeof row.endMs === "number" &&
    Number.isSafeInteger(row.endMs) &&
    row.endMs > row.startMs &&
    typeof row.text === "string" &&
    !!row.text.trim() &&
    typeof row.translation === "string" &&
    typeof row.note === "string" &&
    typeof row.sourceUrl === "string" &&
    (row.kind === undefined || row.kind === "quote" || row.kind === "note") &&
    (row.trackId === undefined || typeof row.trackId === "string") &&
    (row.onBoard === undefined || typeof row.onBoard === "boolean") &&
    !!parseSentenceSource(row.sourceUrl)
  );
}

export function formatSentenceTime(ms: number): string {
  const minutes = Math.floor(ms / 60000);
  const seconds = Math.floor(ms / 1000) % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}.${String(ms % 1000).padStart(3, "0")}`;
}
