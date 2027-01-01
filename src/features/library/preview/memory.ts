import type { LibraryArticle } from "../types";
import type { BoardBlock, BoardComposition } from "../whiteboard/blocks";
import type { BoardDocument, CardSize, Point } from "../whiteboard/document";
import type { StudyCard } from "../whiteboard/materials";

export const memoryMedia = {
  videoUrl: "/preview/memory-demo.mp4",
  posterUrl: "/preview/memory-cover.jpg",
};
const passage = [
  "Memory is not a perfect recording, but a constructive process.",
  "记忆并不是完美的记录，而是一个重建的过程。",
  "Understanding how we remember can help us learn better, and even live a happier life.",
  "理解我们如何记忆，可以帮助我们更好地学习，甚至拥有更幸福的生活。",
  "The more you practice retrieval, the stronger your memory becomes.",
  "你越是练习回忆，你的记忆就会越强大。",
];

export function createMemoryArticle(canonicalUrl: string): LibraryArticle {
  return {
    entry: {
      id: "memory-board-demo",
      canonicalUrl,
      title: "The Art of Remembering",
      author: "Lateron · 本地演示",
      summary: "Memory, Forgetting, and the Science of Learning",
      coverUrl: memoryMedia.posterUrl,
      kind: "video",
      savedAtSeconds: 0,
      updatedAtSeconds: 0,
      isRead: true,
      isStarred: false,
      isArchived: false,
    },
    content: {
      entryId: "memory-board-demo",
      bodyKey: "memory-board-demo-v1",
      resultJson: "{}",
    },
    markdown: `# The Art of Remembering\n\nMemory, Forgetting, and the Science of Learning\n\n${passage.join("\n\n")}`,
    marks: [],
    sentences: [],
    metadata: {
      platformId: "memory",
      kind: "video",
      siteName: "Lateron Demo",
      videoDuration: "0:12",
      videoPoster: memoryMedia.posterUrl,
    },
  };
}

export function memoryMaterials(article: LibraryArticle) {
  const sourceUrl = article.entry.canonicalUrl;
  const initial: StudyCard[] = [
    {
      id: `video:${article.entry.id}`,
      kind: "video",
      text: article.entry.title,
      startMs: 0,
      durationMs: 12000,
      sourceUrl,
    },
  ];
  const baseCues: StudyCard[] = [0, 1, 2].map((i) => ({
    id: `cue:memory:${i}`,
    kind: "frame",
    text: passage[i * 2]!,
    translation: passage[i * 2 + 1],
    sourceUrl,
    startMs: i * 4000,
  }));
  const frames = baseCues.map((cue, index): StudyCard => ({
    ...cue,
    id: `frame:memory:${index}`,
    imageUrl: `/preview/memory-frame-${index * 4}.jpg`,
  }));
  return { initial, frames, baseCues, tracks: [], sourceUrl };
}

/** These presets are just ordinary compositions: no demo-only card renderer. */
export function memoryBoardDocument(article: LibraryArticle): BoardDocument {
  const doc: BoardDocument = { entries: {}, links: [] };
  const sourceUrl = article.entry.canonicalUrl;
  function card(
    key: string,
    position: Point,
    size: CardSize,
    label: string,
    blocks: Omit<BoardBlock, "id">[],
    tone: BoardComposition["tone"] = "paper",
    layout: BoardComposition["layout"] = "stack",
  ) {
    const id = `note:memory-${key}`;
    doc.entries[id] = {
      position,
      size,
      material: { id, kind: "note", text: "" },
      composition: {
        label,
        tone,
        layout,
        blocks: blocks.map((block, i) => ({
          ...block,
          id: `${id}:block:${i}`,
        })),
      },
    };
    return id;
  }
  doc.entries[`video:${article.entry.id}`] = {
    position: { x: 0, y: 0 },
    size: { width: 720, height: 405 },
  };
  card(
    "title",
    { x: 0, y: 438 },
    { width: 740, height: 110 },
    "",
    [
      {
        type: "heading",
        text: "The Art of Remembering",
        style: "serif",
        emphasis: true,
      },
      {
        type: "text",
        text: "Memory, Forgetting, and the Science of Learning",
        style: "serif",
      },
    ],
    "clear",
  );
  const reading = card(
    "reading",
    { x: 0, y: 563 },
    { width: 512, height: 325 },
    "",
    [
      { type: "text", text: passage[0]!, style: "serif" },
      { type: "translation", text: passage[1]! },
      { type: "text", text: passage[2]!, style: "serif", emphasis: true },
      { type: "translation", text: passage[3]! },
      { type: "text", text: passage[4]!, style: "serif" },
      { type: "translation", text: passage[5]! },
    ],
    "clear",
  );
  const knowledge = card(
    "knowledge",
    { x: 770, y: 28 },
    { width: 470, height: 218 },
    "视频知识",
    [
      { type: "image", text: "", url: "/preview/memory-brain.svg" },
      { type: "heading", text: "How Memory Works?", style: "serif" },
      {
        type: "text",
        text: "The brain doesn’t store perfect copies — it rebuilds memories from patterns.",
      },
      { type: "source", text: "from this demo", url: sourceUrl, startMs: 4000 },
    ],
    "paper",
    "media",
  );
  const quote = card(
    "quote",
    { x: 805, y: 255 },
    { width: 370, height: 365 },
    "值得记住",
    [
      { type: "quote", text: passage[2]!, style: "serif" },
      { type: "divider", text: "" },
      {
        type: "note",
        text: "Memory is a skill,\nnot a storage. ✨",
        style: "hand",
      },
      { type: "source", text: "我的笔记 · 刚刚" },
    ],
    "warm",
  );
  const ai = card(
    "ai",
    { x: 1220, y: 326 },
    { width: 270, height: 328 },
    "AI 解读",
    [
      {
        type: "ai",
        text: "解释记忆如何帮助我们学习。",
        detail:
          "记忆不是被动储存，而是主动重建。每一次回忆，都在重新连接已有的知识。\n\n理解这个机制，我们就能用更有效的方法学习，而不是一遍遍重复阅读。",
        example: true,
      },
      { type: "divider", text: "" },
      {
        type: "list",
        text: "记忆可以被训练\n主动回忆胜过被动复习\n把知识运用到真实生活",
      },
    ],
  );
  card("postcard", { x: 1290, y: 18 }, { width: 220, height: 270 }, "", [
    { type: "image", text: "", url: "/preview/memory-brain.svg" },
    { type: "note", text: "记忆的奇妙之处", style: "hand" },
  ]);
  const word = card(
    "word",
    { x: 548, y: 582 },
    { width: 240, height: 322 },
    "语境词典",
    [
      { type: "vocabulary", text: "retrieval", detail: "/rɪˈtriːvəl/ · n." },
      { type: "translation", text: "检索；回忆；找回" },
      {
        type: "text",
        text: "The process of recalling information from memory.",
        style: "serif",
      },
      { type: "source", text: "查看原句", url: sourceUrl, startMs: 8000 },
    ],
  );
  card(
    "practice",
    { x: 812, y: 664 },
    { width: 368, height: 232 },
    "我的思考",
    [
      {
        type: "note",
        text: "少一点重复阅读，\n多一点主动回忆。",
        style: "hand",
      },
      { type: "text", text: "合上笔记，试着用自己的话解释今天学到的内容。" },
      { type: "tags", text: "记忆方法, 主动回忆" },
    ],
    "blue",
  );
  doc.links = [
    { source: reading, target: word },
    { source: knowledge, target: quote },
    { source: quote, target: ai },
  ];
  return doc;
}
