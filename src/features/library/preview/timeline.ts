import type { LibraryArticle } from "../types";
import type { StudyCard } from "../whiteboard/materials";
import type { BoardDocument } from "../whiteboard/document";
import { createComposition } from "../whiteboard/blocks";
import { createTimelineState } from "../whiteboard/timeline-model";
import { previewCards, previewMedia } from "./lesson";
import * as m from "../../../paraglide/messages.js";

export const TIMELINE_DEMO_ID = "timeline-study-demo";
export function createTimelineArticle(sourceUrl: string): LibraryArticle {
  const sample = previewCards("youtube", sourceUrl);
  return {
    entry: {
      id: TIMELINE_DEMO_ID, canonicalUrl: sourceUrl,
      title: m.preview_timeline_example(), author: "Lateron Signal Lab",
      summary: "One source. Many ways to learn.", coverUrl: previewMedia.posterUrl,
      kind: "video", savedAtSeconds: 0, updatedAtSeconds: 0,
      isRead: true, isStarred: false, isArchived: false,
    },
    content: { entryId: TIMELINE_DEMO_ID, bodyKey: "timeline-demo-v1", resultJson: "{}" },
    markdown: sample.cues.map((cue) => `${cue.text}\n\n${cue.translation}`).join("\n\n"),
    marks: [], sentences: [],
    metadata: { platformId: "timeline", kind: "video", siteName: "Lateron Demo", videoDuration: "0:28", videoPoster: previewMedia.posterUrl },
  };
}

export function timelineDemoMaterials(article: LibraryArticle) {
  const sourceUrl = article.entry.canonicalUrl;
  const sample = previewCards("youtube", sourceUrl);
  const notes: StudyCard[] = [
    { id: "note:timeline-period", kind: "note", text: "", note: "周期是完成一次重复所需的时间；频率是每秒重复的次数。", startMs: 5000, endMs: 8000, sourceUrl },
    { id: "note:timeline-alias", kind: "note", text: "", note: "相同的离散采样点，不一定对应同一条连续曲线。", startMs: 23000, endMs: 28000, sourceUrl },
    { id: "note:timeline-reflect", kind: "note", text: "", note: "先关掉字幕，用自己的话解释一次，再回来看哪里没理解。", sourceUrl },
    { id: "note:timeline-question", kind: "note", text: "", startMs: 4000, endMs: 8000, sourceUrl },
  ];
  const initial: StudyCard[] = [
    { id: `video:${article.entry.id}`, kind: "video", text: article.entry.title, startMs: 0, durationMs: 28000, sourceUrl },
    ...sample.chapters, ...sample.frames, ...sample.words, ...notes,
  ];
  return { initial, frames: sample.frames, baseCues: sample.cues, tracks: [], sourceUrl };
}

export function timelineDemoDocument(article: LibraryArticle): BoardDocument {
  const ai = createComposition("ai", "note:timeline-question");
  ai.label = "理解周期与频率";
  ai.blocks[0] = {
    ...ai.blocks[0]!, text: "为什么频率是周期的倒数？",
    detail: "频率描述每秒完成多少次重复，周期描述一次重复需要多少秒。周期为 1 秒时，每秒重复 1 次，所以频率为 1 Hz。",
    example: true,
  };
  return {
    entries: {
      [`video:${article.entry.id}`]: { position: { x: 0, y: 24 }, size: { width: 420, height: 236 } },
      "note:timeline-question": { composition: ai },
    },
    links: [
      { source: "word:frequency", target: "note:timeline-period" },
      { source: "cue:frequency", target: "note:timeline-question", kind: "ai-reference" },
      { source: "frame:period", target: "note:timeline-question", kind: "ai-reference" },
    ],
    timeline: createTimelineState(),
  };
}
