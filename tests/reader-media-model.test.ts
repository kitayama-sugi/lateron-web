import { expect, it, spyOn } from "bun:test";
import { createReaderMediaIndex } from "../src/features/library/reader/media";
import { loadSubtitleVtt } from "../src/features/library/reader/subtitles";

const sourceUrl = "https://www.youtube.com/watch?v=abcDEF12345";
const signal = new AbortController().signal;
const subtitleResult = {
  platform: "youtube",
  sourceUrl,
  track: { id: "en", language: "en", name: "English" },
  cues: [{ start: 1.5, duration: 1, text: "Hello" }],
};

for (const platform of ["youtube", "bilibili"]) {
  it(`${platform} uses official playback for v1 videos only and keeps transcript text selectable`, async () => {
    const url =
      platform === "youtube"
        ? sourceUrl
        : "https://www.bilibili.com/video/BV17x411w7KC?p=2";
    const video = { version: 1, platform, sourceUrl: url, chapters: [],
      identity: platform === "youtube" ? { videoId: "abcDEF12345" } : { bvid: "BV17x411w7KC", part: 2 } };
    const index = createReaderMediaIndex(
      {
        platform, video,
        type: "video",
        sourceUrl: url,
        media: [{ kind: "video", url: "https://cdn.test/legacy.mp4" }],
        subtitleResult: { ...subtitleResult, platform, sourceUrl: url },
      },
      url,
    );
    expect(index.officialPlayback).toBe(true);
    expect(index.resolveVideoSources(index.resources[0]!)).toEqual([]);
    const markdown =
      "Description\n\n## Transcript (English)\n\n**[00:01]** Hello";
    expect(index.displayMarkdown(markdown)).toBe(markdown);
    expect(
      await loadSubtitleVtt(index.resources[0]!.subtitles![0]!, signal),
    ).toContain("00:00:01.500 --> 00:00:02.500");
    for (const invalid of [undefined, { ...video, version: 0 }, { ...video, platform: "other" },
      { ...video, identity: null }, { ...video, sourceUrl: url + "&t=2" },
      { ...video, chapters: [{ startSec: 2, title: "Old" }] }]) {
      const old = createReaderMediaIndex({ platform, type: "video", sourceUrl: url,
        video: invalid, media: [{ kind: "video", url: "https://cdn.test/legacy.mp4" }], subtitleResult }, url);
      expect(old.officialPlayback).toBe(false);
      expect(old.resources).toEqual([]);
      expect(old.subtitles).toEqual([]);
    }
    const mismatched = createReaderMediaIndex({ platform, type: "video", sourceUrl: url, video,
      subtitleResult: { ...subtitleResult, platform, sourceUrl: url + "&t=2" },
      extra: { [platform]: { transcript: { trackId: "en", segments: [{ startMs: 0, text: "old" }] } } } }, url);
    expect(mismatched.subtitles).toEqual([]);
  });
}

it("groups Facebook variants by saved attachment and leaves direct playback unchanged", () => {
  const index = createReaderMediaIndex(
    {
      platform: "facebook",
      type: "video",
      media: [
        ...["hd.mp4", "sd.mp4", "list.m3u8", "list.mpd"].map((url) => ({
          resourceId: "0",
          kind: "video",
          url,
        })),
        { resourceId: "1", kind: "video", url: "another.mp4" },
      ],
    },
    "https://www.facebook.com/reel/101",
  );
  expect(index.officialPlayback).toBe(false);
  expect(
    index.trailingMedia(new Set()).map((video) => video.variants.length),
  ).toEqual([4, 1]);
  expect(index.resourceFor("hd.mp4")).toBe(index.resourceFor("list.mpd"));
  expect(index.resolveVideoSources(index.resources[0]!)).not.toHaveLength(0);
});

it("keeps non-video media independent and scopes subtitles to their own source", () => {
  const index = createReaderMediaIndex(
    {
      platform: "generic_web",
      type: "richtext",
      media: [
        { kind: "video", url: "/first.mp4" },
        { kind: "video", url: "/second.mp4" },
      ],
      subtitleResult,
    },
    "https://example.com/article",
  );
  expect(index.resources).toHaveLength(2);
  expect(index.resources.every((resource) => !resource.subtitles)).toBe(true);
  expect(index.officialPlayback).toBe(false);
});

it("loads saved remote WebVTT and Bilibili captions as plain timed text", async () => {
  const fetcher = spyOn(globalThis, "fetch");
  try {
    const track = {
      id: "en",
      language: "en",
      label: "English",
      url: "https://example.com/subtitles",
    };
    fetcher.mockResolvedValueOnce(
      new Response(
        "WEBVTT\n\n1\n00:01.000 --> 00:02.500 align:start\n<c>Hello</c> &amp; bye",
      ),
    );
    expect(await loadSubtitleVtt(track, signal)).toBe(
      "WEBVTT\n\n00:00:01.000 --> 00:00:02.500\nHello &amp; bye\n",
    );
    fetcher.mockResolvedValueOnce(
      Response.json({ body: [{ from: 0, to: 3, content: "<Hello>" }] }),
    );
    expect(
      await loadSubtitleVtt({ ...track, format: "bilibili" }, signal),
    ).toContain("00:00:03.000\n&lt;Hello&gt;");
  } finally {
    fetcher.mockRestore();
  }
});
