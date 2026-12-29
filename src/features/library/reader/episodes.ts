export interface ReaderEpisode {
  id: string;
  index: number;
  title: string;
  sourceUrl: string;
  thumbnailUrl?: string;
  duration?: number;
  unavailable?: boolean;
}
export interface ReaderPlaylist {
  platform: "youtube" | "bilibili";
  id: string;
  title: string;
  sourceUrl: string;
  entries: ReaderEpisode[];
  selectedId: string | null;
  hasMore: boolean;
}

function sourcePage(platform: string, input: unknown) {
  if (typeof input !== "string") return undefined;
  try {
    const url = new URL(input);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return undefined;
    if (platform === "youtube") {
      if (!["www.youtube.com", "youtube.com", "m.youtube.com"].includes(url.hostname) ||
        url.pathname !== "/watch" || !/^[\w-]{11}$/.test(url.searchParams.get("v") || "")) return undefined;
    } else if (platform === "bilibili") {
      if (!["www.bilibili.com", "bilibili.com", "m.bilibili.com"].includes(url.hostname) ||
        !/^\/(?:video\/BV[A-Za-z0-9]{10}\/?|bangumi\/play\/ep\d+\/?)$/.test(url.pathname)) return undefined;
      if (url.searchParams.has("p") && !/^[1-9]\d{0,5}$/.test(url.searchParams.get("p")!)) return undefined;
    } else return undefined;
    return url;
  } catch { return undefined; }
}

export function readReaderPlaylist(input: unknown): ReaderPlaylist | undefined {
  if (!input || typeof input !== "object") return undefined;
  const row = input as Record<string, unknown>;
  const platform = row.platform;
  if ((platform !== "youtube" && platform !== "bilibili") || typeof row.id !== "string" || !row.id || row.id.length > 200 ||
    typeof row.sourceUrl !== "string" || !Array.isArray(row.entries)) return undefined;
  try {
    const source = new URL(row.sourceUrl);
    if (source.protocol !== "https:" || source.username || source.password || source.port ||
      !(platform === "youtube" ? ["www.youtube.com", "youtube.com", "m.youtube.com"].includes(source.hostname)
        : ["www.bilibili.com", "bilibili.com", "m.bilibili.com"].includes(source.hostname))) return undefined;
    if (platform === "youtube" && source.searchParams.get("list") !== row.id) return undefined;
    if (platform === "youtube" && source.pathname !== "/playlist" && !sourcePage(platform, row.sourceUrl)) return undefined;
    if (platform === "bilibili" && !/^\/(?:video\/(?:BV[A-Za-z0-9]{10}|av\d+)\/?|bangumi\/(?:play\/(?:ep|ss)|media\/md)\d+\/?)$/.test(source.pathname)) return undefined;
  } catch { return undefined; }
  const entries: ReaderEpisode[] = [];
  const seen = new Set<string>();
  for (const raw of row.entries.slice(0, 1000)) {
    if (!raw || typeof raw !== "object") continue;
    const entry = raw as Record<string, unknown>;
    const url = sourcePage(platform, entry.sourceUrl);
    if (!url || (platform === "youtube" && url.searchParams.get("list") !== row.id) ||
      typeof entry.id !== "string" || !entry.id || entry.id.length > 256 || seen.has(entry.id) ||
      typeof entry.index !== "number" || !Number.isSafeInteger(entry.index) || entry.index < 1) continue;
    seen.add(entry.id);
    entries.push({ id: entry.id, index: entry.index, sourceUrl: url.href,
      title: typeof entry.title === "string" ? entry.title.slice(0, 1000) : String(entry.index),
      thumbnailUrl: typeof entry.thumbnailUrl === "string" && entry.thumbnailUrl.startsWith("https://") ? entry.thumbnailUrl.slice(0, 2000) : undefined,
      duration: typeof entry.duration === "number" && Number.isFinite(entry.duration) && entry.duration > 0 ? entry.duration : undefined,
      unavailable: entry.unavailable === true,
    });
  }
  if (!entries.length) return undefined;
  return { platform, id: row.id, title: typeof row.title === "string" ? row.title.slice(0, 1000) : "", sourceUrl: row.sourceUrl,
    entries, selectedId: entries.some(entry => entry.id === row.selectedId) ? String(row.selectedId) : null, hasMore: row.hasMore === true };
}

export function episodeResultMatches(playlist: ReaderPlaylist, episode: ReaderEpisode, result: Record<string, unknown>) {
  if (result.platform !== playlist.platform) return false;
  const expected = sourcePage(playlist.platform, episode.sourceUrl), actual = sourcePage(playlist.platform, result.sourceUrl);
  if (!expected || !actual) return false;
  return playlist.platform === "youtube" ? expected.searchParams.get("v") === actual.searchParams.get("v")
    : expected.pathname.replace(/\/$/, "") === actual.pathname.replace(/\/$/, "") &&
      (expected.searchParams.get("p") || "1") === (actual.searchParams.get("p") || "1");
}
