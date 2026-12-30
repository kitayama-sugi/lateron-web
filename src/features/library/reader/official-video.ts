export interface OfficialVideoEmbed {
  platform: "youtube" | "bilibili";
  embedUrl: string;
  sourceUrl: string;
}

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function officialVideoEmbed(
  sourceUrl: string,
  platform?: string,
  metadata?: Record<string, unknown>,
): OfficialVideoEmbed | undefined {
  let source: URL;
  try {
    source = new URL(sourceUrl);
  } catch {
    return undefined;
  }
  if (
    source.protocol !== "https:" ||
    source.username ||
    source.password ||
    source.port
  )
    return undefined;
  const host = source.hostname;
  if (
    (!platform || platform === "youtube") &&
    ["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be"].includes(
      host,
    )
  ) {
    const id =
      host === "youtu.be"
        ? source.pathname.slice(1)
        : source.pathname === "/watch"
          ? source.searchParams.get("v")
          : source.pathname.match(
              /^\/(?:shorts|embed|live)\/([\w-]{11})\/?$/,
            )?.[1];
    const list = source.searchParams.get("list");
    const validId = typeof id === "string" && /^[\w-]{11}$/.test(id);
    const validList = typeof list === "string" && /^[\w-]{1,200}$/.test(list);
    if (!validId && !(validList && source.pathname === "/playlist"))
      return undefined;
    const embed = new URL(
      validId
        ? `https://www.youtube.com/embed/${id}`
        : "https://www.youtube.com/embed/videoseries",
    );
    if (validList) embed.searchParams.set("list", list);
    const index = Number(source.searchParams.get("index"));
    if (Number.isSafeInteger(index) && index > 0)
      embed.searchParams.set("index", String(index - 1));
    embed.searchParams.set("autoplay", "0");
    return {
      platform: "youtube",
      embedUrl: embed.href,
      sourceUrl: source.href,
    };
  }
  if (
    (!platform || platform === "bilibili") &&
    ["bilibili.com", "www.bilibili.com", "m.bilibili.com"].includes(host)
  ) {
    const video = source.pathname.match(
      /^\/video\/(BV[A-Za-z0-9]{10}|av\d+)\/?$/,
    );
    const season = source.pathname.match(
      /^\/bangumi\/(?:play\/(ep|ss)|media\/(md))(\d+)\/?$/,
    );
    const data = record(record(metadata?.extra).bilibili);
    const embed = new URL("https://player.bilibili.com/player.html");
    if (season) {
      const selectedId = record(data.playlist).selectedId;
      const episodeId =
        season[1] === "ep"
          ? season[3]
          : typeof selectedId === "string"
            ? selectedId.match(/^ep(\d+)$/)?.[1]
            : undefined;
      if (!episodeId) return undefined;
      embed.searchParams.set("episodeId", episodeId);
      if (season[1] === "ss") embed.searchParams.set("seasonId", season[3]!);
    } else if (video) {
      const id = video[1]!;
      embed.searchParams.set(
        id.startsWith("BV") ? "bvid" : "aid",
        id.startsWith("BV") ? id : id.slice(2),
      );
    } else return undefined;
    const part = Number(source.searchParams.get("p") || "1");
    embed.searchParams.set(
      "p",
      String(Number.isSafeInteger(part) && part > 0 ? part : 1),
    );
    embed.searchParams.set("autoplay", "0");
    embed.searchParams.set("danmaku", "0");
    embed.searchParams.set("poster", "1");
    return {
      platform: "bilibili",
      embedUrl: embed.href,
      sourceUrl: source.href,
    };
  }
  return undefined;
}

// Official embed timestamps are used instead of retaining expiring CDN URLs.
export function officialReplayUrl(embed: OfficialVideoEmbed, startMs: number) {
  const url = new URL(embed.embedUrl);
  if (Number.isFinite(startMs) && startMs >= 0) {
    url.searchParams.set(
      embed.platform === "youtube" ? "start" : "t",
      String(
        embed.platform === "youtube"
          ? Math.floor(startMs / 1000)
          : startMs / 1000,
      ),
    );
    url.searchParams.set("autoplay", "1");
  }
  return url.href;
}
