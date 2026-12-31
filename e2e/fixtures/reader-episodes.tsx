import { useState } from "react";
import { createRoot } from "react-dom/client";
import {
  setSessionToken,
  verifySessionUser,
} from "../../src/features/auth/session";
import { ReaderMediaSection } from "../../src/features/library/reader/ReaderMediaSection";
import { SavedSentences } from "../../src/features/library/reader/SavedSentences";
import { createReaderMediaIndex } from "../../src/features/library/reader/media";
import type { OfficialReplay } from "../../src/features/library/reader/ReaderOfficialVideo";

setSessionToken("test-session");
verifySessionUser("test-session", "test-user");
const query = new URLSearchParams(location.search);
const bili = query.has("bilibili"),
  bangumi = query.has("bangumi"),
  listOnly = query.has("playlist-only");
const platform = bili || bangumi ? "bilibili" : "youtube";
const sources = query.has("live")
  ? [
      bili
        ? "https://www.bilibili.com/video/BV1GJ411x7h7/"
        : "https://www.youtube.com/watch?v=iCvmsMzlF7o",
    ]
  : bangumi
    ? [
        "https://www.bilibili.com/bangumi/play/ep12",
        "https://www.bilibili.com/bangumi/play/ep13",
      ]
    : bili
      ? [
          "https://www.bilibili.com/video/BV17x411w7KC/?p=1",
          "https://www.bilibili.com/video/BV17x411w7KC/?p=2",
        ]
      : ["abcDEF12345", "ZYXwvut9876", "private0001"].map(
          (id, i) =>
            `https://www.youtube.com/watch?v=${id}&list=PLtest&index=${i + 1}`,
        );
const parent = listOnly
  ? "https://www.youtube.com/playlist?list=PLtest"
  : sources[0]!;
const sourceUrl = parent.replace(/&list=.*$/, "").replace(/\/(?:\?p=1)?$/, "");
const entries = sources.map((sourceUrl, i) => ({
  id: String(i + 1),
  index: i + 1,
  title: ["First", "Second", "Private"][i],
  sourceUrl,
  unavailable: i === 2,
}));
const metadata = {
  type: "video",
  platform,
  sourceUrl,
  video: {
    version: 1, platform, sourceUrl, chapters: [],
    identity: listOnly ? { playlistId: "PLtest" } : bangumi ? { episodeId: "12" }
      : bili ? { bvid: sourceUrl.split("/").at(-1), part: 1 } : { videoId: new URL(sourceUrl).searchParams.get("v") },
  },
  media: [{ kind: "video", url: location.origin + "/full.mp4" }],
  playlist: query.has("live")
    ? undefined
    : {
        platform,
        id: bangumi ? "ss34" : bili ? "BV17x411w7KC" : "PLtest",
        title: "Series",
        sourceUrl: parent,
        entries,
        selectedId: listOnly ? null : entries[0]!.id,
        hasMore: false,
      },
};
const index = createReaderMediaIndex(metadata, sourceUrl);
function Fixture() {
  const [replay, setReplay] = useState<OfficialReplay>();
  return (
    <>
      <ReaderMediaSection
        mediaIndex={index}
        inlineUrls={new Set()}
        replay={replay}
      />
      <SavedSentences
        entry="test"
        busy={false}
        performWrite={async () => true}
        sentences={[
          {
            id: "sentence",
            sourceUrl, kind: "quote", trackId: "en",
            startMs: 1250,
            endMs: 2500,
            text: "Learning sentence",
            translation: "",
            note: "",
          },
        ]}
        onReplay={(sentence) =>
          setReplay((value) => ({
            sourceUrl: sentence.sourceUrl,
            startMs: sentence.startMs,
            revision: (value?.revision || 0) + 1,
          }))
        }
      />
    </>
  );
}
createRoot(document.getElementById("root")!).render(<Fixture />);
