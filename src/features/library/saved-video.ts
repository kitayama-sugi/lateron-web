export interface SavedVideo {
  version: 1;
  platform: "youtube" | "bilibili";
  sourceUrl: string;
  identity: Record<string, unknown>;
  durationMs?: number;
  chapters: { title: string; startMs: number }[];
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export function isStudySource(url: string) {
  return /^https?:\/\/(?:[\w-]+\.)*(?:youtube\.com|youtu\.be|bilibili\.com)\//i.test(url);
}

// The saved address, not a directory selection or a captured page URL, owns playback.
export function readSavedVideo(metadata: unknown, url: string): SavedVideo | undefined {
  if (!record(metadata) || metadata.type !== "video" || metadata.sourceUrl !== url) return;
  const video = metadata.video;
  if (!record(video) || video.version !== 1 || video.sourceUrl !== url ||
      video.platform !== metadata.platform || !record(video.identity)) return;
  if (video.platform === "youtube") {
    if (!/^https:\/\/www\.youtube\.com\/(?:watch\?v=[\w-]{11}|playlist\?list=[\w-]+)$/.test(url)) return;
  } else if (video.platform === "bilibili") {
    if (!/^https:\/\/www\.bilibili\.com\/(?:video\/BV[\da-zA-Z]{10}(?:\?p=(?:[2-9]|[1-9]\d+))?|bangumi\/(?:play\/(?:ep|ss)|media\/md)\d+)$/.test(url)) return;
  } else return;
  if (video.durationMs !== undefined && (!Number.isSafeInteger(video.durationMs) || Number(video.durationMs) <= 0)) return;
  if (!Array.isArray(video.chapters) || !video.chapters.every(chapter =>
    record(chapter) && Number.isSafeInteger(chapter.startMs) && Number(chapter.startMs) >= 0 && typeof chapter.title === "string")) return;
  return video as unknown as SavedVideo;
}
