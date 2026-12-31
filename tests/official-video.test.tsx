import { expect, it } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import {
  officialReplayUrl,
  officialVideoEmbed,
} from "../src/features/library/reader/official-video";
import { createReaderMediaIndex } from "../src/features/library/reader/media";
import { ReaderOfficialVideo } from "../src/features/library/reader/ReaderOfficialVideo";

it("builds official YouTube and Bilibili embeds without CDN links, preserving playlists, parts and episodes", () => {
  const yt = officialVideoEmbed(
    "https://www.youtube.com/watch?v=abcDEF12345&list=PLtest&index=2",
  )!;
  expect(yt.embedUrl).toContain("/embed/abcDEF12345");
  expect(yt.embedUrl).toContain("list=PLtest&index=1");
  expect(officialReplayUrl(yt, 1250)).toContain("start=1");
  const bili = officialVideoEmbed(
    "https://www.bilibili.com/video/BV17x411w7KC/?p=2",
  )!;
  expect(bili.embedUrl).toContain("bvid=BV17x411w7KC&p=2");
  expect(officialReplayUrl(bili, 1250)).toContain("t=1.25");
  const episode = officialVideoEmbed(
    "https://www.bilibili.com/bangumi/play/ep13",
  )!;
  expect(episode.embedUrl).toContain("episodeId=13");
  expect(
    officialVideoEmbed("https://www.youtube.com/playlist?list=PLtest")
      ?.embedUrl,
  ).toContain("/embed/videoseries");
});

it("rejects wrong hosts, credentials, ports and platform mismatches", () => {
  for (const url of [
    "https://evil.test/watch?v=abcDEF12345",
    "http://www.youtube.com/watch?v=abcDEF12345",
    "https://user:pass@www.youtube.com/watch?v=abcDEF12345",
    "https://www.youtube.com:444/watch?v=abcDEF12345",
    "https://www.youtube.com/watch?v=invalid",
    "https://www.bilibili.com/video/BV17x411w7KC/extra",
  ])
    expect(officialVideoEmbed(url)).toBeUndefined();
  expect(
    officialVideoEmbed(
      "https://www.youtube.com/watch?v=abcDEF12345",
      "facebook",
    ),
  ).toBeUndefined();
});

it("renders an official iframe and origin fallback, never a custom video or audio element", () => {
  const sourceUrl = "https://www.youtube.com/watch?v=abcDEF12345";
  const index = createReaderMediaIndex(
    { platform: "youtube", type: "video", media: [], sourceUrl,
      video: { version: 1, platform: "youtube", sourceUrl, identity: { videoId: "abcDEF12345" }, chapters: [] } },
    sourceUrl,
  );
  const html = renderToStaticMarkup(<ReaderOfficialVideo mediaIndex={index} />);
  expect(html).toContain("<iframe");
  expect(html).toContain("https://www.youtube.com/embed/abcDEF12345");
  expect(html).toContain('target="_blank"');
  expect(html).not.toContain("<video");
  expect(html).not.toContain("<audio");
});
