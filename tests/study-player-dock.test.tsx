import { expect, it } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { StudyPlayerDock } from "../src/features/library/reader/StudyPlayerDock";
import { createReaderMediaIndex } from "../src/features/library/reader/media";

const sourceUrl = "https://www.youtube.com/watch?v=abcDEF12345";
const mediaIndex = createReaderMediaIndex(
  {
    platform: "youtube",
    type: "video",
    sourceUrl,
    video: {
      version: 1,
      platform: "youtube",
      sourceUrl,
      identity: {},
      chapters: [],
    },
  },
  sourceUrl,
);

it("starts with a single inline preview player rather than a second mini player", () => {
  const html = renderToStaticMarkup(
    <StudyPlayerDock
      scrollRoot={{ current: null }}
      mediaIndex={mediaIndex}
      videoRef={{ current: null }}
      localMedia={{ videoUrl: "/preview/sampling.mp4" }}
      onTime={() => {}}
      onSourceChange={() => {}}
    />,
  );
  expect(html).toContain('class="study-player-box"');
  expect(html).toContain('class="study-player-dock"');
  expect(html.match(/<video\b/g)).toHaveLength(1);
  expect(html).not.toContain("<iframe");
  expect(html).not.toContain('data-floating="true"');
  expect(html).not.toContain('class="study-player-dock-actions"');
});

it("keeps one official iframe inside the same docking shell", () => {
  const html = renderToStaticMarkup(
    <StudyPlayerDock
      scrollRoot={{ current: null }}
      mediaIndex={mediaIndex}
      videoRef={{ current: null }}
      onTime={() => {}}
      onSourceChange={() => {}}
    />,
  );
  expect(html.match(/<iframe\b/g)).toHaveLength(1);
  expect(html).not.toContain("<video");
  expect(html).toContain("enablejsapi=1");
  expect(html).not.toContain('data-floating="true"');
});
