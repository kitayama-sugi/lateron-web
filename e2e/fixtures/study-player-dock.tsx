import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { StudyPlayerDock } from "../../src/features/library/reader/StudyPlayerDock";
import { createReaderMediaIndex } from "../../src/features/library/reader/media";
import type { OfficialReplay } from "../../src/features/library/reader/ReaderOfficialVideo";
import "../../src/styles/reader/study.css";

const bili = new URLSearchParams(location.search).has("bilibili");
const platform = bili ? "bilibili" : "youtube";
const sourceUrl = bili
  ? "https://www.bilibili.com/video/BV17x411w7KC"
  : "https://www.youtube.com/watch?v=abcDEF12345";
const mediaIndex = createReaderMediaIndex(
  {
    platform,
    type: "video",
    sourceUrl,
    video: { version: 1, platform, sourceUrl, identity: {}, chapters: [] },
  },
  sourceUrl,
);
function Fixture() {
  const root = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [replay, setReplay] = useState<OfficialReplay>();
  return (
    <>
      <style>{`#root{width:100%}.fixture-scroll{width:min(900px,100vw);height:520px;overflow:auto}.study-player-box .reader-video-frame{height:auto}.fixture-seek{position:fixed;top:4px;right:4px;z-index:50}`}</style>
      <button
        className="fixture-seek"
        onClick={() =>
          setReplay((value) => ({
            sourceUrl,
            startMs: 6000,
            revision: (value?.revision ?? 0) + 1,
          }))
        }
      >
        Seek saved cue
      </button>
      <div className="fixture-scroll" ref={root}>
        <h1>Study player</h1>
        <StudyPlayerDock
          scrollRoot={root}
          mediaIndex={mediaIndex}
          videoRef={video}
          replay={replay}
          onTime={() => {}}
          onSourceChange={() => {}}
        />
        <div style={{ height: 1800 }}>Transcript fixture</div>
      </div>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<Fixture />);
