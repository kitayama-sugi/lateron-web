export interface OfficialVideoEmbed {
  platform: "youtube" | "bilibili";
  embedUrl: string;
  sourceUrl: string;
  /** Present for a specific YouTube video, absent for a playlist-only embed. */
  videoId?: string;
}

export function officialVideoEmbed(
  sourceUrl: string,
  platform?: string,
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
      videoId: validId ? id : undefined,
    };
  }
  if (
    (!platform || platform === "bilibili") &&
    ["bilibili.com", "www.bilibili.com", "m.bilibili.com"].includes(host)
  ) {
    const video = source.pathname.match(
      /^\/video\/(BV[A-Za-z0-9]{10}|av\d+)\/?$/,
    );
    const episode = source.pathname.match(/^\/bangumi\/play\/ep(\d+)\/?$/);
    const embed = new URL("https://player.bilibili.com/player.html");
    if (episode) {
      embed.searchParams.set("episodeId", episode[1]!);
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

export type YouTubeClockListener = (
  videoId: string | undefined,
  timeMs: number | null,
) => void;

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** Subscribe to the official iframe's messages without reading its document. */
export function listenToYouTubeClock(
  frame: HTMLIFrameElement,
  embed: OfficialVideoEmbed,
  report: YouTubeClockListener,
) {
  const view = frame.ownerDocument.defaultView;
  if (!view || embed.platform !== "youtube") return;
  const url = new URL(embed.embedUrl);
  if (url.origin !== "https://www.youtube.com") return;
  const playlist = url.searchParams.has("list");
  let videoId: string | undefined;
  let playlistIndex: number | undefined;
  let retry: number | undefined;

  function post(message: Record<string, unknown>) {
    frame.contentWindow?.postMessage(
      JSON.stringify({ ...message, id: frame.id, channel: "widget" }),
      url.origin,
    );
  }

  const start = () => {
    view.clearTimeout(retry);
    videoId = playlist ? undefined : embed.videoId;
    playlistIndex = undefined;
    report(videoId, null);
    // YouTube may install its message handler after the iframe load event.
    let attempts = 0;
    const listen = () => {
      post({ event: "listening" });
      if (++attempts < 20) retry = view.setTimeout(listen, 250);
    };
    listen();
  };

  const changingVideo = (state: unknown) => state === -1 || state === 5 ||
    (state === 0 && (playlist || playlistIndex !== undefined));

  const receive = (event: MessageEvent) => {
    if (
      event.origin !== url.origin || !event.source ||
      event.source !== frame.contentWindow
    ) return;
    let message: unknown = event.data;
    if (typeof message === "string") {
      try {
        message = JSON.parse(message);
      } catch {
        return;
      }
    }
    if (!record(message)) return;
    if (message.event === "onReady") {
      view.clearTimeout(retry);
      for (const name of ["onStateChange", "onError"])
        post({ event: "command", func: "addEventListener", args: [name] });
      return;
    }
    const info = message.info;
    if (
      message.event === "onError" ||
      (message.event === "onStateChange" && changingVideo(info))
    ) {
      videoId = undefined;
      report(undefined, null);
      return;
    }
    if (
      (message.event !== "infoDelivery" && message.event !== "initialDelivery") ||
      !record(info)
    ) return;
    view.clearTimeout(retry);
    let nextId = videoId;
    // Time and identity arrive in separate updates. A new playlist item must
    // identify itself before its subsequent time-only updates can be used.
    if ((playlist && message.event === "initialDelivery") || changingVideo(info.playerState))
      nextId = undefined;
    if (typeof info.playlistIndex === "number" && info.playlistIndex >= 0) {
      if (info.playlistIndex !== playlistIndex) nextId = undefined;
      playlistIndex = info.playlistIndex;
    }
    if ("videoData" in info || "videoUrl" in info) {
      const id = record(info.videoData) ? info.videoData.video_id : undefined;
      nextId = typeof id === "string" && /^[\w-]{11}$/.test(id)
        ? id
        : typeof info.videoUrl === "string"
          ? officialVideoEmbed(info.videoUrl, "youtube")?.videoId
          : undefined;
    }
    if (nextId !== videoId) {
      videoId = nextId;
      report(videoId, null);
    }
    if ("currentTime" in info) {
      const seconds = info.currentTime;
      const ms = typeof seconds === "number" && seconds >= 0 ? Math.round(seconds * 1000) : NaN;
      report(videoId, videoId && Number.isSafeInteger(ms) ? ms : null);
    }
  };

  view.addEventListener("message", receive);
  frame.addEventListener("load", start);
  start();
  return () => {
    view.clearTimeout(retry);
    frame.removeEventListener("load", start);
    view.removeEventListener("message", receive);
  };
}
