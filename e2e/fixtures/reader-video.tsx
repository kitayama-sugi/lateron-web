import { createRoot } from "react-dom/client";
import { ReaderVideo } from "../../src/features/library/reader/ReaderVideo";
import { createReaderMediaIndex } from "../../src/features/library/reader/media";

const base = location.origin;
const formats = [
  {
    kind: "video",
    url: base + "/full.mp4",
    streamType: "muxed",
    mimeType: "video/mp4",
    videoCodec: "avc1.42E01E",
    audioCodec: "mp4a.40.2",
    formatId: "18",
    qualityLabel: "360p",
  },
  {
    kind: "video",
    url: base + "/video.mp4",
    backupUrls: [base + "/video-backup.mp4"],
    streamType: "videoOnly",
    mimeType: "video/mp4",
    videoCodec: "avc1.42E01E",
    formatId: "137",
    qualityLabel: "1080p",
    audioGroupId: "en",
  },
  {
    kind: "video",
    url: base + "/alternate.webm",
    streamType: "videoOnly",
    mimeType: "video/webm",
    videoCodec: "vp9",
    qualityLabel: "1080p",
    audioGroupId: "en",
  },
  {
    kind: "video",
    url: base + "/full.mp4?fps=60",
    streamType: "muxed",
    mimeType: "video/mp4",
    videoCodec: "avc1.42E01E",
    height: 1080,
    fps: 59.94,
  },
  {
    kind: "video",
    url: base + "/blocked.mp4",
    backupUrls: [base + "/blocked-backup.mp4"],
    streamType: "videoOnly",
    mimeType: "video/mp4",
    videoCodec: "avc1.42E01E",
    formatId: "136",
    qualityLabel: "720p",
    audioGroupId: "en",
  },
  {
    kind: "audio",
    url: base + "/audio-delayed.m4a",
    streamType: "audioOnly",
    mimeType: "audio/mp4",
    audioCodec: "mp4a.40.2",
    formatId: "140",
    audioGroupId: "en",
    bitrate: 128000,
  },
  ...Array.from({ length: 264 }, (_, i) => ({
    kind: "audio",
    url: base + "/unused-audio-" + i,
    streamType: "audioOnly",
    mimeType: "audio/mp4",
    audioCodec: "mp4a.40.2",
    formatId: "140-" + i,
    audioGroupId: "en",
    bitrate: 64000,
  })),
];
// Keep the generic direct-player regression independent of official YouTube playback.
const index = createReaderMediaIndex(
  {
    kind: "video",
    platformId: "generic_web",
    media: [
      {
        kind: "video",
        variants: formats.map((row) => ({
          ...row,
          codecs: [row.videoCodec, row.audioCodec].filter(Boolean).join(", "),
          hasVideo: row.kind !== "audio",
          hasAudio: row.kind === "audio" || row.streamType === "muxed",
        })),
      },
    ],
  },
  "https://example.com/video",
);
const media = index.resources[0]!;
media.rejectedFormats = [
  { formatId: "313", qualityLabel: "2160p", reason: "access_denied" },
];
const sources = index.resolveVideoSources(media);
createRoot(document.getElementById("root")!).render(
  <ReaderVideo
    media={media}
    sources={sources}
    canonicalUrl={index.canonicalUrl}
  />,
);
