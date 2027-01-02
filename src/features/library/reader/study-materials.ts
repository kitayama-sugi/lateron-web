import { isStudySource, readSavedVideo } from "../saved-video";
import { previewCards } from "../preview/lesson";
import type { LibraryArticle } from "../types";
import type { ReaderMediaIndex } from "./media";
import type { ReaderSubtitle } from "./subtitles";

export type CardKind =
  | "answer"
  | "timestamp"
  | "chapter"
  | "frame"
  | "highlight"
  | "word"
  | "note";

export interface StudyCard {
  id: string;
  kind: CardKind;
  text: string;
  startMs?: number;
  endMs?: number;
  sourceUrl?: string;
  translation?: string;
  note?: string;
  imageUrl?: string;
  sentence?: string;
  meaning?: string;
  language?: string;
  trackId?: string;
}

function string(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

export function frameUrl(value: unknown) {
  const url = string(value);
  if (
    /^\/(?![\/\\])/.test(url) ||
    /^data:image\/(?:png|jpeg|webp|gif);base64,/i.test(url)
  )
    return url;
  try {
    const parsed = new URL(url);
    if (
      ["https:", "http:"].includes(parsed.protocol) &&
      !parsed.username &&
      !parsed.password
    )
      return parsed.href;
  } catch {
    /* A saved frame may have expired or be missing. */
  }
  return undefined;
}

export function clockTime(ms: number) {
  const seconds = Math.floor(ms / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  const tail = String(seconds % 60).padStart(2, "0");
  return hours
    ? `${hours}:${String(minutes).padStart(2, "0")}:${tail}`
    : `${minutes}:${tail}`;
}

function markdownChapters(markdown: string) {
  const section =
    markdown.match(
      /^#{1,3}\s+(?:Chapters|视频章节|章节)\s*\r?$\n([\s\S]*?)(?=^#{1,3}\s|(?![\s\S]))/im,
    )?.[1] ?? "";
  const entries: { title: string; startMs: number }[] = [];
  for (const line of section.split("\n")) {
    const match = line.match(
      /^\s*(?:[-*]\s+)?[`\[]?((?:\d+:)?\d+:[0-5]\d)[`\]]?\s+(.+?)\s*$/,
    );
    if (match)
      entries.push({
        title: match[2]!,
        startMs:
          match[1]!.split(":").reduce((n, part) => n * 60 + Number(part), 0) *
          1000,
      });
  }
  return entries;
}

function timeKey(card: StudyCard) {
  return JSON.stringify([card.sourceUrl, card.startMs, card.text]);
}

function combineCues(cards: StudyCard[]) {
  const byTime = new Map<string, StudyCard>();
  for (const card of cards) {
    const key = timeKey(card);
    const prior = byTime.get(key);
    if (prior) {
      byTime.set(key, {
        ...prior,
        translation: prior.translation || card.translation,
        imageUrl: prior.imageUrl || card.imageUrl,
        note: prior.note || card.note,
      });
    } else {
      byTime.set(key, card);
    }
  }
  return [...byTime.values()].sort((a, b) => a.startMs! - b.startMs!);
}

function trackCards(
  track: ReaderSubtitle,
  cues: NonNullable<ReaderSubtitle["cues"]>,
  sourceUrl: string,
): StudyCard[] {
  return cues.map((cue, index) => ({
    id: `cue:track:${track.id}:${index}:${Math.round(cue.start * 1000)}`,
    kind: "frame",
    text: cue.text,
    startMs: Math.round(cue.start * 1000),
    endMs: cue.duration === undefined ? undefined : Math.round((cue.start + cue.duration) * 1000),
    sourceUrl,
    language: track.language,
    trackId: track.id,
  }));
}

export function prepareStudyMaterials(
  article: LibraryArticle, media: ReaderMediaIndex, previewPlatform?: "bilibili" | "youtube",
) {
  const sourceUrl = article.entry.canonicalUrl;
  const isVideo = article.entry.kind === "video";
  const video = isVideo ? readSavedVideo(article.metadata, sourceUrl) : undefined;
  if (isVideo && isStudySource(sourceUrl) && !video) {
    return { initial: [] as StudyCard[], transcript: [] as StudyCard[], sourceUrl: "" };
  }
  const preview = previewPlatform ? previewCards(previewPlatform, sourceUrl) : undefined;
  const chapterData = isVideo ? video?.chapters ?? [] : markdownChapters(article.markdown);
  const chapters: StudyCard[] = preview?.chapters ?? [
    ...new Map(chapterData.map((c) => [c.startMs, c])).values(),
  ]
    .sort((a, b) => a.startMs - b.startMs)
    .map((c) => ({
      id: `chapter:${c.startMs}`,
      kind: "chapter",
      text: c.title,
      startMs: c.startMs,
      sourceUrl,
    }));
  const frames = preview?.frames ?? [];
  const words = preview?.words ?? (video ? article.videoWords ?? [] : [])
    .filter((item) => item.sourceUrl === sourceUrl && typeof item.trackId === "string")
    .map((item): StudyCard => ({
      id: `word:${item.id}`,
      kind: "word",
      text: item.word,
      meaning: item.meaning,
      sentence: item.anchor.text,
      translation: item.translation,
      startMs: item.anchor.startMs,
      endMs: item.anchor.endMs,
      trackId: item.trackId,
      sourceUrl: item.sourceUrl,
    }));
  const answers = (video ? article.qa ?? [] : [])
    .filter((round) => round.conversationId === "video-study")
    .map((round): StudyCard => ({
      id: `answer:${round.id}`,
      kind: "answer",
      text: round.question,
      note: round.answer,
    }));
  const saved = (article.sentences ?? [])
    .filter(s => !isVideo || (s.sourceUrl === sourceUrl && typeof s.trackId === "string" &&
      (s.kind === "quote" || s.kind === "note")))
    .map((s): StudyCard => ({
    id: `sentence:${s.id}`,
    kind: s.kind === "note" ? "timestamp" : "highlight",
    text: s.text,
    translation: s.translation,
    note: s.note,
    startMs: s.startMs,
    endMs: s.endMs,
    trackId: s.trackId,
    sourceUrl: s.sourceUrl,
  }));
  const baseCues = combineCues([
    ...(preview?.cues ?? []),
    ...saved
      .filter((s) => s.kind !== "timestamp")
      .map((s): StudyCard => ({
        ...s,
        kind: "frame",
        id: `cue:${s.id}`,
      })),
  ]);
  const tracks = media.subtitles ?? [];
  const localCues = combineCues([
    ...baseCues,
    ...tracks.flatMap((t) => (t.cues ? trackCards(t, t.cues, sourceUrl) : [])),
  ]);
  const marks = article.marks
    .filter((mark) => mark.hasHighlight)
    .map((mark): StudyCard => {
      // Only attach a timestamp when the quote identifies a single cue.
      const matching = localCues.filter(
        (c) =>
          c.text.includes(mark.quote) || c.translation?.includes(mark.quote),
      );
      const cue = matching.length === 1 ? matching[0] : undefined;
      return {
        id: `mark:${mark.id}`,
        kind: "highlight",
        text: mark.quote,
        note: mark.note,
        startMs: cue?.startMs,
        sourceUrl: cue?.sourceUrl,
      };
    });
  const initial = [...chapters, ...frames, ...saved, ...marks, ...words, ...answers];
  if (article.note?.body.trim()) {
    initial.push({ id: `article-note:${article.entry.id}`, kind: "note", text: "", note: article.note.body });
  }
  for (const mark of article.marks) {
    if (!mark.hasHighlight && mark.note?.trim()) {
      initial.push({ id: `mark:${mark.id}`, kind: "highlight", text: mark.quote, note: mark.note });
    }
  }
  const primary = media.canonicalUrl === sourceUrl ? tracks.find(track => track.cues?.length) : undefined;
  const transcript = preview?.cues ?? (primary?.cues ? trackCards(primary, primary.cues, sourceUrl) : []);
  return { initial, transcript, sourceUrl };
}

export function cardContext(card: StudyCard) {
  return [
    card.startMs === undefined ? "" : `[${clockTime(card.startMs)}]`,
    card.text,
    card.sentence,
    card.translation,
    card.meaning,
    card.note,
  ]
    .filter(Boolean)
    .join("\n");
}
