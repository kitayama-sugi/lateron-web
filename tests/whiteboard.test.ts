import { decodeLibrarySnapshot } from "../src/features/library/sync-model";
import { expect, test } from "bun:test";
import { buildChatRequestBody } from "../src/features/library/ai/completion";
import { DEFAULT_AI_CONFIG } from "../src/features/library/ai/config";
import { createReaderMediaIndex } from "../src/features/library/reader/media";
import {
  boardCards,
  connectCards,
  decodeDocument,
  emptyDocument,
  hideCards,
  linkedCards,
  patchCard,
  placeCard,
} from "../src/features/library/whiteboard/document";
import {
  collectMaterials,
  type StudyCard,
} from "../src/features/library/whiteboard/materials";
import { initialLayout } from "../src/features/library/whiteboard/layout";
import type { LibraryArticle } from "../src/features/library/types";

const url = "https://www.bilibili.com/video/BV17x411w7KC?p=2";
const article: LibraryArticle = {
  entry: {
    id: "entry",
    canonicalUrl: url,
    title: "Lesson",
    author: "",
    summary: "",
    kind: "video",
    savedAtSeconds: 0,
    updatedAtSeconds: 0,
    isRead: true,
    isStarred: false,
    isArchived: false,
  },
  content: { bodyKey: "body", resultJson: "{}" },
  marks: [
    {
      id: "mark",
      quote: "speed",
      anchors: [],
      hasHighlight: true,
      color: "pink",
      style: "wavy",
      createdAtSeconds: 1,
    },
  ],
  markdown:
    "## Chapters\n\n- `00:23` Second\n- `00:00` First\n\n## Transcript\n\nWords",
  metadata: {
    platform: "bilibili",
    type: "video",
    sourceUrl: url,
    video: {
      version: 1, platform: "bilibili", sourceUrl: url,
      identity: { bvid: "BV17x411w7KC", part: 2 },
      chapters: [{ title: "Second", startMs: 23000 }, { title: "First", startMs: 0 }],
    },
    subtitleResult: {
      platform: "bilibili", sourceUrl: url, track: { id: "en" },
      cues: [
        { start: 23.45, duration: 1.55, text: "Measure speed." },
        { start: 30, duration: 1, text: "Compare speed." },
      ],
    },
  },
  sentences: [
    {
      id: "sentence", kind: "quote", trackId: "en",
      sourceUrl: url,
      startMs: 23450,
      endMs: 24999,
      text: "Measure speed.",
      translation: "测量速度。",
      note: "Keep this.",
    },
  ],
};

test("old video payloads cannot produce a board, even with chapters in Markdown", () => {
  const metadata = { ...article.metadata, video: undefined, parseResult: article.metadata,
    extra: { bilibili: { chapters: [{ title: "Old", startSec: 4 }] } } };
  const media = createReaderMediaIndex(metadata, url);
  const data = collectMaterials({ ...article, metadata }, article.markdown, media);
  expect(data.initial).toEqual([]);
  expect(data.tracks).toEqual([]);
  expect(data.baseCues).toEqual([]);
});

test("v1 ignores old chapter and vocabulary fields and never infers note kind from the text", () => {
  const metadata = { ...article.metadata,
    video: { version: 1, sourceUrl: url, platform: "bilibili", identity: { part: 2 }, chapters: [] },
    study: { chapters: [{ title: "Old", startMs: 0 }], vocabulary: [{ word: "old", startMs: 100 }] } };
  const quote = { ...article.sentences![0]!, text: "播放时间点" };
  const data = collectMaterials({ ...article, marks: [], metadata, sentences: [quote,
    { ...quote, id: "missing", kind: undefined }, { ...quote, id: "other", sourceUrl: url.replace("p=2", "p=3") }] },
    article.markdown, createReaderMediaIndex(metadata, url));
  expect(data.initial.map(card => card.kind)).toEqual(["video", "highlight"]);
});

test("v1 video collections retain ordered chapters, saved bilingual cues and the original Bilibili part", () => {
  const media = createReaderMediaIndex(article.metadata, url);
  const data = collectMaterials(article, article.markdown, media);
  const chapters = data.initial.filter((c) => c.kind === "chapter");
  expect(chapters.map((c) => c.text)).toEqual(["First", "Second"]);
  expect(chapters.map((c) => c.startMs)).toEqual([0, 23000]);
  expect(data.baseCues[0]).toMatchObject({
    sourceUrl: url,
    startMs: 23450,
    translation: "测量速度。",
  });
  // A short selection repeated in different cues must not acquire an arbitrary playback target.
  expect(
    data.initial.find((c) => c.id === "mark:mark")?.startMs,
  ).toBeUndefined();
  const positions = initialLayout(data.initial);
  expect(positions.get(chapters[0]!.id)!.x).toBe(
    positions.get(chapters[1]!.id)!.x,
  );
  expect(positions.get(chapters[0]!.id)!.y).toBeLessThan(
    positions.get(chapters[1]!.id)!.y,
  );
});

test("setting aside a card preserves source notes, edits, geometry, and its links on restore", () => {
  const { initial } = collectMaterials(
    article,
    article.markdown,
    createReaderMediaIndex(article.metadata, url),
  );
  const source = initial.find((c) => c.id === "sentence:sentence")!;
  const memo: StudyCard = { id: "note:ask", kind: "note", text: "" };
  const anchor = { x: 270, y: 170 };
  let doc = placeCard(emptyDocument(), memo, { x: 100, y: 250 }, false);
  doc = patchCard(doc, memo.id, { ai: true, note: "Compare these" });
  doc = placeCard(doc, source, anchor, true);
  doc = connectCards(connectCards(doc, source.id, memo.id, "ai-reference"), source.id, memo.id, "ai-reference");
  expect(doc.links).toHaveLength(1);
  doc = hideCards(doc, [source.id]);
  doc = decodeDocument(JSON.stringify(doc));
  expect(doc.entries[source.id]).toMatchObject({
    hidden: true,
    position: anchor,
  });
  expect(doc.entries[source.id]!.material).toBeUndefined();
  expect(linkedCards(memo.id, boardCards(initial, doc), doc)).toEqual([]);
  expect(article.sentences![0]!.note).toBe("Keep this.");
  doc = placeCard(doc, source, anchor, true);
  expect(linkedCards(memo.id, boardCards(initial, doc), doc)).toEqual([source]);
  expect(doc.entries[memo.id]!.note).toBe("Compare these");
  expect(decodeDocument("bad-json")).toEqual(emptyDocument());
});

test("linked frames use each provider's image input format while text-only requests keep their wire shape", () => {
  const images = [
    "data:image/png;base64,AQID",
    "https://images.example/frame.jpg",
  ];
  const messages = [
    { role: "user" as const, content: "Compare the frames", images },
  ];
  const openai = buildChatRequestBody(
    { ...DEFAULT_AI_CONFIG, protocol: "openai" },
    "",
    messages,
  );
  expect(openai.messages).toMatchObject([
    {},
    {
      content: [
        { type: "text" },
        { type: "image_url", image_url: { url: images[0] } },
        { type: "image_url", image_url: { url: images[1] } },
      ],
    },
  ]);
  const anthropic = buildChatRequestBody(
    { ...DEFAULT_AI_CONFIG, protocol: "anthropic" },
    "",
    messages,
  );
  expect(anthropic.messages).toMatchObject([
    {
      content: [
        { type: "text" },
        { source: { type: "base64", media_type: "image/png", data: "AQID" } },
        { source: { type: "url", url: images[1] } },
      ],
    },
  ]);
  expect(
    buildChatRequestBody({ ...DEFAULT_AI_CONFIG, protocol: "anthropic" }, "", [
      { role: "user", content: "Hello" },
    ]).messages,
  ).toEqual([{ role: "user", content: "Hello" }]);
});

test("synced video opens with one current-part card, study records and no transcript nodes", () => {
  const id = "24fd031a-2b75-46c7-b190-465125ab1599";
  const anchor = { startMs: 12450, endMs: 13450, text: "Test the signal" };
  const video = {
    version: 1,
    platform: "bilibili",
    sourceUrl: url,
    durationMs: 60000,
    identity: { part: 2 },
    chapters: [{ title: "Signals", startMs: 0 }],
  };
  const metadata = {
    type: "video",
    platform: "bilibili",
    sourceUrl: url,
    video,
    subtitleResult: {
      platform: "bilibili",
      sourceUrl: url,
      track: { id: "en" },
      cues: [
        { start: 12.45, duration: 1, text: anchor.text },
        { start: 16, duration: 1, text: "Drawer only" },
      ],
    },
  };
  const round = {
    id: "summary",
    conversation_id: "video-study",
    body_key: "body",
    question: "Why?",
    answer: "Answer",
    sources: [],
    edited_micros: 5,
  };
  const snapshot = decodeLibrarySnapshot({
    version: "1",
    folders: [],
    tags: [],
    entry_tags: [],
    entry_folders: [],
    articles: [
      {
        entry: {
          id: "entry",
          canonical_url: url,
          title: "Signals",
          author: "",
          summary: "",
          kind: "video",
          cover_url: "https://example.org/cover.jpg",
          is_read: 0,
          is_starred: 0,
          is_archived: 0,
          saved_at: 1,
          updated_at: 1,
          body_revision: "1",
        },
        content: {
          entry_id: "entry",
          body_key: "body",
          result_json: JSON.stringify(metadata),
        },
        marks: [],
        position: {
          entry_id: "entry",
          position_json: JSON.stringify({
            version: "lateron.video.position.v1",
            positionMs: 15000,
            durationMs: 60000,
          }),
          progress: 0.25,
          updated_at: 2,
        },
        sentences: [
          {
            ...anchor,
            id,
            sourceUrl: url,
            kind: "note",
            text: "播放时间点",
            trackId: "en",
            note: "Remember",
            translation: "",
            onBoard: false,
          },
        ],
        videoWords: [
          {
            id,
            anchor,
            sourceUrl: url,
            trackId: "en",
            word: "signal",
            meaning: "信号",
            translation: "测试信号",
            onBoard: false,
          },
        ],
        qa: [round, { ...round, id: "ignore", conversation_id: "other" }],
      },
    ],
  });
  const synced = snapshot.articles[0]!;
  expect(synced.sentences?.[0]).toMatchObject({
    kind: "note",
    trackId: "en",
    onBoard: false,
  });
  const media = createReaderMediaIndex(
    synced.metadata,
    url,
    synced.entry.coverUrl,
  );
  const result = collectMaterials(synced, "", media);
  expect(result.initial.map((card) => card.kind)).toEqual([
    "video",
    "chapter",
    "timestamp",
    "word",
    "answer",
  ]);
  expect(result.initial[0]).toMatchObject({
    id: "video:entry",
    sourceUrl: url,
    startMs: 15000,
    durationMs: 60000,
    imageUrl: "https://example.org/cover.jpg",
  });
  expect(result.initial[2]).toMatchObject({ note: "Remember", startMs: 12450 });
  expect(result.initial[3]).toMatchObject({
    sentence: anchor.text,
    meaning: "信号",
    startMs: 12450,
    sourceUrl: url,
  });
  expect(result.tracks[0]?.cues).toHaveLength(2);
  expect(result.baseCues).toEqual([]);
  const doc = placeCard(
    emptyDocument(),
    result.initial[0]!,
    { x: 34, y: 56 },
    true,
  );
  const changed = collectMaterials(
    { ...synced, position: undefined, videoWords: [] },
    "",
    media,
  );
  const cards = boardCards(
    changed.initial,
    decodeDocument(JSON.stringify(doc)),
  );
  expect(cards.get("video:entry")?.startMs).toBe(0);
  expect(cards.has(`word:${id}`)).toBe(false);
  expect(doc.entries["video:entry"]?.position).toEqual({ x: 34, y: 56 });
});

test("a video without captions or chapters still has a single playable card and ignores scroll offsets", () => {
  const metadata = {
    platform: "youtube",
    type: "video",
    sourceUrl: "https://www.youtube.com/watch?v=abcdefghijk",
    video: { version: 1, platform: "youtube", sourceUrl: "https://www.youtube.com/watch?v=abcdefghijk",
      identity: { videoId: "abcdefghijk" }, chapters: [] },
  };
  const saved = {
    ...article,
    metadata,
    marks: [],
    sentences: [],
    entry: { ...article.entry, canonicalUrl: metadata.sourceUrl },
    position: { positionJson: '{"version":1,"progress":0.9}', progress: 0.9 },
  };
  const { initial } = collectMaterials(
    saved,
    "",
    createReaderMediaIndex(metadata, metadata.sourceUrl),
  );
  expect(initial).toMatchObject([
    { kind: "video", startMs: 0, sourceUrl: metadata.sourceUrl },
  ]);
  expect(initialLayout(initial).size).toBe(1);
  expect(
    collectMaterials(
      { ...article, entry: { ...article.entry, kind: "article" } },
      "",
      createReaderMediaIndex({}, "https://example.org/"),
    ).initial.some((c) => c.kind === "video"),
  ).toBe(false);
});
