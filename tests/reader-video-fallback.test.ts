import { expect, it } from "bun:test";
import type { ReaderMediaVariant, ReaderVideoSource } from "../src/features/library/reader/media";
import { orderByPlaybackSupport } from "../src/features/library/reader/videoQuality";
import { ReaderVideoFallback } from "../src/features/library/reader/videoFallback";

function variant(url: string): ReaderMediaVariant {
  return { url, protocol: "http", hasVideo: true, hasAudio: false, headers: {}, backupUrls: [] };
}
function source(video: ReaderMediaVariant, url = video.url, audio?: string): ReaderVideoSource {
  return { variant: video, url, isExpired: false, hasCustomHeaders: false, hasSplitAudio: Boolean(audio),
    audio: audio ? { url: audio, variant: { ...variant(audio), hasVideo: false, hasAudio: true }, isExpired: false } : undefined };
}

it("a video URL failure skips every audio combination and restores the last working format", () => {
  const web = variant("/web");
  const tv = variant("/tv");
  const sources = [source(web), ...Array.from({ length: 265 }, (_, i) => source(tv, "/tv", "/audio" + i))];
  const fallback = new ReaderVideoFallback();
  expect(fallback.select(sources, 0)).toBe(0);
  fallback.ready(0);
  expect(fallback.select(sources, 1)).toBe(1);
  expect(fallback.fail(sources, 1, "video")).toEqual({ next: 0, restored: true });
  expect(fallback.select(sources, 1)).toBeNull();
});

it("tries only backups belonging to the selected format, with at most three attempts", () => {
  const tv = variant("/tv");
  const other = variant("/other");
  const sources = [...Array.from({ length: 8 }, (_, i) => source(tv, "/tv" + i)), source(other)];
  const fallback = new ReaderVideoFallback();
  fallback.select(sources, 0);
  expect(fallback.fail(sources, 0, "video")).toEqual({ next: 1, restored: false });
  expect(fallback.fail(sources, 1, "video")).toEqual({ next: 2, restored: false });
  expect(fallback.fail(sources, 2, "video")).toEqual({ next: null, restored: false });
});

it("an audio failure can retain the same video URL and use a different audio backup", () => {
  const video = variant("/tv");
  const sources = [source(video, "/tv", "/audio1"), source(video, "/tv", "/audio2")];
  const fallback = new ReaderVideoFallback();
  fallback.select(sources, 0);
  expect(fallback.fail(sources, 0, "audio")).toEqual({ next: 1, restored: false });
  fallback.ready(1);
  expect(fallback.fail(sources, 0, "video")).toBeUndefined();
});

it("duplicate events and stale readiness cannot advance another format's fallback", () => {
  const web = variant("/web");
  const tv = variant("/tv");
  const sources = [source(web), source(tv), source(tv, "/backup")];
  const fallback = new ReaderVideoFallback();
  fallback.select(sources, 0); fallback.ready(0);
  fallback.select(sources, 1); fallback.ready(0);
  expect(fallback.fail(sources, 1, "video")).toEqual({ next: 2, restored: false });
  expect(fallback.fail(sources, 1, "audio")).toBeUndefined();
  expect(fallback.fail(sources, 2, "video")).toEqual({ next: 0, restored: true });
});

it("prefers a supported encoding and retries within the same frame-rate tier", () => {
  const av1 = { ...variant("/av1"), qualityLabel: "1080p60", codecs: "av01", mimeType: "video/mp4" };
  const avc = { ...av1, url: "/avc", qualityLabel: "1080p", fps: 60, codecs: "avc1" };
  const slower = { ...avc, url: "/30", fps: 30 };
  const sources = orderByPlaybackSupport([source(av1), source(slower), source(avc)],
    type => type.includes("avc1") ? "probably" : "");
  expect(sources.map(item => item.url)).toEqual(["/avc", "/av1", "/30"]);
  const fallback = new ReaderVideoFallback();
  expect(fallback.select(sources, 1)).toBe(0);
  expect(fallback.fail(sources, 0, "video")).toEqual({ next: 1, restored: false });
  expect(fallback.fail(sources, 1, "video")?.next).toBeNull();
});

it("resetting for a new article clears failures and never restores the previous article", () => {
  const video = variant("/video");
  const sources = [source(video)];
  const fallback = new ReaderVideoFallback();
  fallback.select(sources, 0); fallback.ready(0);
  expect(fallback.fail(sources, 0, "video")?.next).toBeNull();
  expect(fallback.select(sources, 0)).toBeNull();
  fallback.reset();
  expect(fallback.select(sources, 0)).toBe(0);
});
