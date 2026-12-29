import { createRoot } from "react-dom/client";
import { setSessionToken, verifySessionUser } from "../../src/features/auth/session";
import { ReaderMediaSection } from "../../src/features/library/reader/ReaderMediaSection";
import { createReaderMediaIndex } from "../../src/features/library/reader/media";

setSessionToken("test-session"); verifySessionUser("test-session", "test-user");
const parent = "https://www.youtube.com/watch?v=abcDEF12345&list=PLtest&index=1";
const episodes = ["abcDEF12345", "ZYXwvut9876", "blocked0001", "mismatch001", "expired0001", "private0001"].map((id, i) => ({
  id: id + ":" + (i + 1), index: i + 1, title: ["First", "Second", "Blocked", "Mismatch", "Expired", "Private"][i],
  sourceUrl: `https://www.youtube.com/watch?v=${id}&list=PLtest&index=${i + 1}`, unavailable: i === 5,
}));
const muxed = (url: string) => ({ kind: "video", streamType: "muxed", url: location.origin + url, formatId: "18", mimeType: "video/mp4" });
const listOnly = new URLSearchParams(location.search).has("playlist-only");
const index = createReaderMediaIndex({ type: "video", platform: "youtube", sourceUrl: parent,
  media: listOnly ? [] : [muxed("/full.mp4")], playlist: { platform: "youtube", kind: "playlist", id: "PLtest", title: "Series", sourceUrl: parent,
    entries: episodes, selectedId: listOnly ? null : episodes[0]!.id, hasMore: false } }, parent);
const requests: string[] = [];
Object.assign(window, { episodeRequests: requests });
window.addEventListener("message", event => {
  if (event.source !== window || event.origin !== location.origin || event.data?.source !== "lateron-reader") return;
  const request = event.data;
  if (request.type === "episode-ping") {
    window.postMessage({ source: "lateron-extension", type: request.type, requestId: request.requestId, result: { version: 1 } }, location.origin); return;
  }
  if (request.type !== "episode") return;
  requests.push(request.episodeId);
  const result = { platform: "youtube", type: "video", title: "Selected", sourceUrl: request.episodeId.startsWith("mismatch") ? parent : request.sourceUrl,
    media: request.episodeId.startsWith("blocked") ? [muxed("/blocked.mp4")] : request.episodeId.startsWith("expired")
      ? [{ ...muxed("/full.mp4"), expiresAt: "2000-01-01T00:00:00Z" }]
      : [{ kind: "video", streamType: "videoOnly", url: location.origin + "/video.mp4", formatId: "137", audioGroupId: "second", mimeType: "video/mp4" },
        { kind: "audio", streamType: "audioOnly", url: location.origin + "/audio-delayed.m4a", formatId: "140", audioGroupId: "second", mimeType: "audio/mp4" }],
  };
  // Browser fixture substitutes only the extension transport. Reader decoding,
  // menus, actual media/403 responses, split audio and player state remain real.
  setTimeout(() => window.postMessage({ source: "lateron-extension", type: "episode", requestId: request.requestId,
    result: { parseResult: result, subtitleResult: { platform: "youtube", sourceUrl: request.sourceUrl,
      track: { id: "second-en", language: "en", name: "English", isAutomatic: false },
      cues: [{ start: 0, duration: 10, text: "Second episode subtitle" }] } } }, location.origin), 100);
});
createRoot(document.getElementById("root")!).render(<ReaderMediaSection mediaIndex={index} inlineUrls={new Set()} />);
