import { expect, it, mock } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { StudyPlayer, type StudyPlayerProps } from "../src/features/library/reader/StudyPlayer";
import { createReaderMediaIndex } from "../src/features/library/reader/media";
import {
  listenToYouTubeClock,
  officialVideoEmbed,
  type YouTubeClockListener,
} from "../src/features/library/reader/official-video";

const savedId = "abcDEF12345";
const otherId = "ZYXwvut9876";
const youtube = `https://www.youtube.com/watch?v=${savedId}`;
const series = "https://www.bilibili.com/bangumi/play/ss12";

function savedIndex(sourceUrl: string, playlist?: object) {
  const platform = sourceUrl === series ? "bilibili" : "youtube";
  return createReaderMediaIndex({
    platform, type: "video", sourceUrl, playlist,
    video: { version: 1, platform, sourceUrl, identity: {}, chapters: [] },
  }, sourceUrl);
}

function markup(props: Partial<StudyPlayerProps> = {}) {
  return renderToStaticMarkup(
    <StudyPlayer mediaIndex={savedIndex(youtube)} videoRef={{ current: null }}
      onTime={() => {}} onSourceChange={() => {}} {...props} />,
  );
}

it("renders the native preview with its controls and poster", () => {
  const html = markup({ localMedia: { videoUrl: "/preview/movie.mp4", posterUrl: "/preview/cover.jpg" } });
  expect(html).toContain('class="study-player"');
  expect(html).toContain("<video");
  expect(html).toContain('src="/preview/movie.mp4"');
  expect(html).toContain('poster="/preview/cover.jpg"');
  expect(html).toContain("controls");
  expect(html).not.toMatch(/<iframe|<button/);
});

it("enables official YouTube messages only for validated playback", () => {
  const html = markup();
  expect(html).toContain("enablejsapi=1");
  expect(html).toContain(`href="${youtube}"`);
  const invalid = createReaderMediaIndex({
    platform: "bilibili", type: "video", sourceUrl: youtube,
    video: { version: 1, platform: "bilibili", sourceUrl: youtube, identity: {}, chapters: [] },
    media: [{ kind: "video", url: "https://cdn.example/movie.mp4" }],
  }, youtube);
  expect(markup({ mediaIndex: invalid })).not.toMatch(/<iframe|<video|cdn\.example/);
});

it("keeps the series link and episode picker when the Bilibili series has no embed", () => {
  const html = markup({ mediaIndex: savedIndex(series, {
    platform: "bilibili", id: "ss12", sourceUrl: series,
    entries: [{ id: "13", index: 1, title: "Episode", sourceUrl: "https://www.bilibili.com/bangumi/play/ep13" }],
  }) });
  expect(html).toContain(`href="${series}"`);
  expect(html).toContain("<select");
  expect(html).not.toMatch(/<iframe|<video/);
});

function clockFixture(sourceUrl: string) {
  const view = Object.assign(new EventTarget(), { setTimeout: () => 1, clearTimeout: () => {} });
  const source = { postMessage: mock((_body: string, _origin: string) => {}) };
  const frame = Object.assign(new EventTarget(), {
    ownerDocument: { defaultView: view }, id: "fixture", contentWindow: source,
  });
  const report = mock<YouTubeClockListener>(() => {});
  const stop = listenToYouTubeClock(frame as unknown as HTMLIFrameElement, officialVideoEmbed(sourceUrl)!, report)!;
  function send(data: unknown, origin = "https://www.youtube.com", sender: object = source) {
    view.dispatchEvent(Object.assign(new Event("message"), { data, origin, source: sender }));
  }
  return { source, report, send, stop };
}

it("accepts clock messages only from the active iframe and exact official origin", () => {
  const { report, source, send, stop } = clockFixture(youtube);
  expect(source.postMessage.mock.calls[0]?.[1]).toBe("https://www.youtube.com");
  report.mockClear();
  const update = JSON.stringify({ event: "infoDelivery", info: { currentTime: 2.125 } });
  send(update, "https://unrelated.example");
  send(update, "https://www.youtube.com", {});
  send("unparseable");
  expect(report).not.toHaveBeenCalled();
  send({ event: "infoDelivery", info: { currentTime: "2.125" } });
  expect(report).toHaveBeenLastCalledWith(savedId, null);
  send(update);
  expect(report).toHaveBeenLastCalledWith(savedId, 2125);
  stop();
  report.mockClear();
  send(update);
  expect(report).not.toHaveBeenCalled();
});

it("holds playlist time until the player identifies its video and clears it on changes", () => {
  const { report, send, stop } = clockFixture(`${youtube}&list=PLtest&index=1`);
  const tick = () => send({ event: "infoDelivery", info: { currentTime: 1.25 } });
  tick();
  expect(report).toHaveBeenLastCalledWith(undefined, null);
  send({ event: "initialDelivery", info: { playlistIndex: 0, videoData: { video_id: savedId } } });
  tick();
  expect(report).toHaveBeenLastCalledWith(savedId, 1250);
  send({ event: "infoDelivery", info: { playlistIndex: 1 } });
  tick();
  expect(report).toHaveBeenLastCalledWith(undefined, null);
  send({ event: "infoDelivery", info: { videoData: { video_id: otherId } } });
  expect(report).toHaveBeenLastCalledWith(otherId, null);
  tick();
  expect(report).toHaveBeenLastCalledWith(otherId, 1250);
  send({ event: "infoDelivery", info: { videoData: {}, currentTime: 4 } });
  expect(report).toHaveBeenLastCalledWith(undefined, null);
  send({ event: "infoDelivery", info: { videoUrl: youtube, currentTime: 4 } });
  expect(report).toHaveBeenLastCalledWith(savedId, 4000);
  send({ event: "onError", info: 101 });
  tick();
  expect(report).toHaveBeenLastCalledWith(undefined, null);
  stop();
});
