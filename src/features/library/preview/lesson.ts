import { createMemoryArticle } from "./memory";
import type { StudyCard } from "../whiteboard/materials";
import * as m from "../../../paraglide/messages.js";
import { tokenBlocks } from "../reader/markdown";
import type { LibraryAnnotation, LibraryArticle } from "../types";

export type PreviewExample = "youtube" | "bilibili" | "memory" | "timeline";
export const previewMedia = {
  videoUrl: "/preview/sampling.mp4",
  posterUrl: "/preview/alias.jpg",
};

const cues = [
  {
    id: "cycles",
    startMs: 0,
    endMs: 4000,
    text: "Four cycles fit in four seconds.",
    translation: "四秒内包含四个完整周期。",
  },
  {
    id: "frequency",
    startMs: 4000,
    endMs: 8000,
    text: "One cycle takes one second. Its frequency is 1 Hz.",
    translation: "每个周期持续一秒，因此频率是 1 Hz。",
  },
  {
    id: "sampler",
    startMs: 8000,
    endMs: 12000,
    text: "At 4 Hz, the sampler records a point every 0.25 seconds.",
    translation: "当采样率为 4 Hz 时，采样器每隔 0.25 秒记录一个点。",
  },
  {
    id: "samples",
    startMs: 12000,
    endMs: 16000,
    text: "Four samples fall in each cycle.",
    translation: "每个周期内有四个采样点。",
  },
  {
    id: "slower",
    startMs: 16000,
    endMs: 21000,
    text: "At 1.25 Hz, the samples lie on both curves.",
    translation: "当采样率降至 1.25 Hz 时，所有采样点同时落在两条曲线上。",
  },
  {
    id: "alias",
    startMs: 21000,
    endMs: 28000,
    text: "A 0.25 Hz alias passes through the same samples.",
    translation: "一条频率为 0.25 Hz 的混叠波形穿过了同一组采样点。",
  },
];

const chapters = [
  {
    id: "period",
    startMs: 0,
    title: "Measure the period",
    titleZh: "测量周期",
    detail:
      "Read time along the horizontal axis. The bracket spans two neighboring crests. Their separation gives the period, and its reciprocal gives the frequency.",
    detailZh:
      "横轴表示时间。括线连接两个相邻的波峰，端点间的时间差就是周期。周期的倒数等于频率。",
  },
  {
    id: "sampling",
    startMs: 8000,
    title: "Take discrete samples",
    titleZh: "离散采样",
    detail:
      "The white dots record amplitude at equally spaced instants. Begin at the rising zero crossing and count the dots before the next rising zero crossing.",
    detailZh:
      "白点记录了等间隔时刻的振幅。从波形向上穿过零点处开始数，到下一次向上穿过零点之前为止。",
  },
  {
    id: "aliasing",
    startMs: 16000,
    title: "Find the alias",
    titleZh: "观察混叠",
    detail:
      "Now the spacing between dots is 0.8 seconds. The slow orange curve and the original green curve have identical values at every dot. The samples alone cannot distinguish these frequencies.",
    detailZh:
      "此时相邻采样点相隔 0.8 秒。橙色慢波与绿色原波在每个白点处的取值都相同。仅凭这些采样值，无法区分两种频率。",
  },
];

const frames = [
  {
    id: "period",
    startMs: 5000,
    cue: cues[1]!,
    note: "邻峰间隔 1 秒 · Adjacent crests are one second apart.",
  },
  {
    id: "samples",
    startMs: 13000,
    cue: cues[3]!,
    note: "每隔四分之一周期取样 · One dot per quarter cycle.",
  },
  {
    id: "alias",
    startMs: 23000,
    cue: cues[5]!,
    note: "两条曲线经过全部白点 · Both curves intersect every sample.",
  },
];

const vocabulary = [
  {
    word: "cycle",
    cue: cues[0]!,
    contextMeaning: "振动的一次完整重复",
    meaning: "循环，周期",
  },
  {
    word: "frequency",
    cue: cues[1]!,
    contextMeaning: "每秒完成的周期数",
    meaning: "频率",
  },
  {
    word: "sampler",
    cue: cues[2]!,
    contextMeaning: "按固定时间间隔记录信号值的装置",
    meaning: "采样器",
  },
  {
    word: "alias",
    cue: cues[5]!,
    contextMeaning: "采样后与原信号无法区分的另一种频率成分",
    meaning: "别名，混叠分量",
  },
];

export function createPreviewArticle(
  example: Exclude<PreviewExample, "timeline">,
  canonicalUrl: string,
): LibraryArticle {
  if (example === "memory") return createMemoryArticle(canonicalUrl);
  const chineseFirst = example === "bilibili";
  const pair = (en: string, zh: string) => (chineseFirst ? [zh, en] : [en, zh]);
  const siteName = chineseFirst ? "Bilibili" : "YouTube";
  const id = `signal-lab-${example}`;
  const bodyKey = `${id}-v1`;
  const published = Date.UTC(2026, 3, 12) / 1000;
  const markdown = chapters
    .flatMap((chapter, index) => [
      `## ${pair(chapter.title, chapter.titleZh).join(" · ")}`,
      ...cues
        .slice(index * 2, index * 2 + 2)
        .flatMap((cue) => pair(cue.text, cue.translation)),
      ...pair(chapter.detail, chapter.detailZh),
    ])
    .join("\n\n");
  const blocks = tokenBlocks(markdown);
  function mark(
    cue: (typeof cues)[number],
    color: LibraryAnnotation["color"],
  ): LibraryAnnotation {
    const quote = chineseFirst ? cue.translation : cue.text;
    const block = blocks.findIndex((item) => item.text.trim() === quote);
    // Use the reader's sanitized block text, including normalized whitespace
    // from the Markdown parser, so both the painted range and tap hitbox match.
    const node = document.createElement("div");
    node.innerHTML = blocks[block]!.html;
    const text = (node.textContent ?? "").replace(/\s+/g, " ");
    return {
      id: `${id}-${cue.id}`,
      entryId: id,
      bodyKey,
      quote,
      color,
      style: "background",
      hasHighlight: true,
      anchors: [{ block, text, start: 0, end: quote.length }],
      createdAtSeconds: published,
    };
  }
  return {
    entry: {
      id,
      canonicalUrl,
      title: chineseFirst
        ? "从采样到混叠：两条波形，同一组采样点"
        : "Seeing aliasing in a sampled wave",
      author: "Lateron Signal Lab",
      summary: m.preview_lesson_summary(),
      coverUrl: previewMedia.posterUrl,
      kind: "video",
      savedAtSeconds: published,
      updatedAtSeconds: published,
      isRead: true,
      isStarred: false,
      isArchived: false,
    },
    content: { entryId: id, bodyKey, resultJson: "{}" },
    markdown,
    marks: [mark(cues[1]!, "green"), mark(cues[4]!, "yellow")],
    sentences: [cues[2]!, cues[5]!].map((cue, index) => ({
      id: `888acc55-6d69-401a-872e-0000000000${chineseFirst ? "2" : "1"}${index}`,
      kind: "quote",
      trackId: "en",
      startMs: cue.startMs,
      endMs: cue.endMs,
      text: cue.text,
      translation: cue.translation,
      sourceUrl: canonicalUrl,
      note:
        index === 0
          ? "4 samples/s × 1 s/cycle = 4 samples/cycle."
          : "|1 − 1.25| = 0.25 Hz.",
    })),
    metadata: {
      platformId: example,
      kind: "video",
      siteName,
      publishedAt: "2026-04-12",
      videoDuration: "0:28",
      videoPoster: previewMedia.posterUrl,
    },
  };
}

// Local sample materials never participate in account sync or video decoding.
export function previewCards(example: string, sourceUrl: string) {
  const chaptersForBoard: StudyCard[] = chapters.map(({ startMs, title, titleZh }) => ({
    id: `chapter:${startMs}`, kind: "chapter", startMs, sourceUrl,
    text: (example === "bilibili" ? [titleZh, title] : [title, titleZh]).join(" · "),
  }));
  const framesForBoard: StudyCard[] = frames.map(({ id, startMs, cue, note }) => ({
    id: `frame:${id}`, kind: "frame", startMs, sourceUrl, note,
    text: cue.text, translation: cue.translation, imageUrl: `/preview/${id}.jpg`,
  }));
  const words: StudyCard[] = vocabulary.map(({ word, cue, contextMeaning }) => ({
    id: `word:${word}`, kind: "word", text: word, meaning: contextMeaning,
    sentence: cue.text, translation: cue.translation, startMs: cue.startMs, endMs: cue.endMs, trackId: "en", sourceUrl, language: "en",
  }));
  const transcript: StudyCard[] = cues.map(cue => ({
    id: `cue:${cue.id}`, kind: "frame", text: cue.text, translation: cue.translation, startMs: cue.startMs, endMs: cue.endMs, trackId: "en", sourceUrl,
  }));
  return { chapters: chaptersForBoard, frames: framesForBoard, words, cues: transcript };
}
