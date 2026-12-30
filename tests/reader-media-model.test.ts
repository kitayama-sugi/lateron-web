import { expect, it, spyOn } from "bun:test";
import { createReaderMediaIndex } from "../src/features/library/reader/media";
import { loadSubtitleVtt } from "../src/features/library/reader/subtitles";

const sourceUrl = "https://www.youtube.com/watch?v=example123";
const signal = new AbortController().signal;
const transcript = {
  trackId: "captions", lang: "en", name: "English",
  segments: [{ startMs: 1250, durationMs: 2000, text: "<b>Hello</b>\n\n00:00 --> 00:01" }],
};

it("preserves grouped saved variants and prefers stored cues over their remote track", async () => {
  const index = createReaderMediaIndex({
    kind: "video", platformId: "youtube",
    media: [{ kind: "video", variants: [
      { url: "/video", itag: 137, qualityLabel: "1080p", hasAudio: false, audioGroupId: "en" },
      { url: "/audio", hasVideo: false, hasAudio: true, audioGroupId: "en" },
    ] }],
    extra: { youtube: { transcript, subtitles: [
      { id: "captions", name: "English", languageCode: "en", url: "https://example.com/captions" },
    ] } },
  }, sourceUrl);
  const video = index.resources[0]!;
  expect(index.resolveVideoSources(video)[0]?.audio?.url).toBe("https://www.youtube.com/audio");
  expect(video.variants[0]).toMatchObject({ formatId: "137", qualityLabel: "1080p" });
  expect(video.subtitles).toHaveLength(1);
  expect(await loadSubtitleVtt(video.subtitles![0]!, signal)).toContain(
    "00:00:01.250 --> 00:00:03.250\n&lt;b&gt;Hello&lt;/b&gt; 00:00 --&gt; 00:01",
  );
});

const parseResult = {
  type: "video", platform: "youtube", sourceUrl,
  media: [
    { kind: "video", url: "/720", streamType: "videoOnly", formatId: "136", duration: 2.5 },
    { kind: "video", url: "/360", streamType: "muxed", formatId: "18" },
    { kind: "audio", url: "/aac", streamType: "audioOnly", formatId: "140" },
    { kind: "audio", url: "/standalone" },
  ],
  formatsWithoutUrl: [{ url: "/unavailable", kind: "video" }],
};
const subtitleResult = { platform: "youtube", sourceUrl,
  track: { id: "en", language: "en", name: "English" },
  cues: [{ start: 1.5, duration: 1, text: "Hello" }],
};

it("adapts public formats and scopes their split audio and subtitle result", async () => {
  const index = createReaderMediaIndex({ parseResult, subtitleResult }, sourceUrl);
  const video = index.resourceFor("/360")!;
  expect(index.resourceFor("/720")).toBe(video);
  expect(index.resolveVideoSources(video).find(s => s.url.endsWith("/720"))?.audio?.url).toEndWith("/aac");
  expect(index.variantFor("/720")?.durationMs).toBe(2500);
  expect(index.trailingMedia(new Set())).toEqual([video, index.resourceFor("/standalone")!]);
  expect(index.resourceFor("/unavailable")).toBeUndefined();
  expect(await loadSubtitleVtt(video.subtitles![0]!, signal)).toContain("00:00:01.500 --> 00:00:02.500");
  const mismatch = createReaderMediaIndex({ parseResult, subtitleResult: { ...subtitleResult,
    sourceUrl: sourceUrl + "2" } }, sourceUrl);
  expect(mismatch.resourceFor("/360")?.subtitles).toBeUndefined();
});

for (const platform of ["youtube", "bilibili"]) {
  it(`groups flat saved ${platform} formats and hides only the saved caption text`, () => {
    const index = createReaderMediaIndex({
      ...parseResult, platform,
      media: [
        { kind: "audio", url: "/aac", streamType: "audioOnly", audioGroupId: "en" },
        { kind: "video", url: "/720", streamType: "videoOnly", audioGroupId: "en" },
        { kind: "video", url: "/360", streamType: "muxed", thumbnailUrl: "/cover" },
      ],
      subtitleResult: { ...subtitleResult, platform },
    }, sourceUrl);
    const video = index.resourceFor("/720")!;
    expect(index.trailingMedia(new Set())).toEqual([video]);
    expect(index.resourceFor("/360")).toBe(video);
    expect(index.resolveVideoSources(video).find(source => source.url.endsWith("/720"))?.audio?.url).toEndWith("/aac");
    const description = "Video description\n\n## Chapters\n\n1. Intro";
    const body = description + "\n\n## Transcript (English)\n\n**[00:01]** Hello";
    expect(index.displayMarkdown(body)).toBe(description);
    expect(index.displayMarkdown(body + " world")).toBe(body + " world");
    expect(video.subtitles?.[0]?.cues?.[0]?.text).toBe("Hello");
  });
}

it("groups Facebook formats by saved attachment, including multi-video posts", () => {
  const index = createReaderMediaIndex({
    platform: "facebook", type: "video",
    media: [
      ...["hd.mp4", "sd.mp4", "list.m3u8", "list.mpd"].map(url => ({ resourceId: "0", kind: "video", url })),
      { resourceId: "1", kind: "video", url: "another.mp4" },
    ],
  }, "https://www.facebook.com/reel/101");
  const videos = index.trailingMedia(new Set());
  expect(videos.map(video => video.variants.length)).toEqual([4, 1]);
  expect(index.resourceFor("hd.mp4")).toBe(index.resourceFor("list.mpd"));
});

it("keeps article media independent even when formats share a thumbnail", () => {
  const index = createReaderMediaIndex({
    parseResult: { ...parseResult, type: "richtext" }, subtitleResult,
  }, sourceUrl);
  expect(index.trailingMedia(new Set())).toHaveLength(4);
  expect(index.resourceFor("/360")).not.toBe(index.resourceFor("/720"));
  expect(index.resources.every(resource => !resource.subtitles)).toBe(true);
});

it("keeps denied format explanations without exposing them as selectable video sources", () => {
  const index = createReaderMediaIndex({ ...parseResult, formatsWithoutUrl: [
    { kind: "video", formatId: "137", qualityLabel: "1080p", unavailableReason: "access_denied" },
    { kind: "video", formatId: "313", qualityLabel: "2160p" },
  ] }, sourceUrl);
  const video = index.resourceFor("/360")!;
  expect(video.rejectedFormats).toEqual([{ formatId: "137", qualityLabel: "1080p", reason: "access_denied" }]);
  expect(index.resolveVideoSources(video).some(source => source.variant.formatId === "137")).toBe(false);
});

it("loads saved remote WebVTT and Bilibili captions as plain timed text", async () => {
  const fetcher = spyOn(globalThis, "fetch");
  try {
    const track = { id: "en", language: "en", label: "English", url: "https://example.com/subtitles" };
    fetcher.mockResolvedValueOnce(new Response("WEBVTT\n\n1\n00:01.000 --> 00:02.500 align:start\n<c>Hello</c> &amp; bye"));
    expect(await loadSubtitleVtt(track, signal)).toBe("WEBVTT\n\n00:00:01.000 --> 00:00:02.500\nHello &amp; bye\n");
    fetcher.mockResolvedValueOnce(Response.json({ body: [{ from: 0, to: 3, content: "<Hello>" }] }));
    expect(await loadSubtitleVtt({ ...track, format: "bilibili" }, signal)).toContain("00:00:03.000\n&lt;Hello&gt;");
  } finally {
    fetcher.mockRestore();
  }
});
