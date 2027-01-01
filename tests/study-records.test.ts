import { expect, test } from "bun:test";
import { applyPreviewEdit, previewNotesKey, readPreviewNotes, savePreviewNotes } from "../src/features/library/preview/notes";
import { createReaderMediaIndex } from "../src/features/library/reader/media";
import { prepareStudyMaterials, putBoardWord, readStudyRecords, videoWordOperation } from "../src/features/library/reader/study-records";
import { isSentence } from "../src/features/library/sentences";
import type { LibraryArticle, LibrarySentence } from "../src/features/library/types";
import { boardCards, boardStorageKey, decodeDocument, emptyDocument, initialBoardDocument, patchCard } from "../src/features/library/whiteboard/document";
import type { StudyCard } from "../src/features/library/whiteboard/materials";

const sourceUrl = "https://www.bilibili.com/video/BV17x411w7KC?p=2";
const otherPart = sourceUrl.replace("p=2", "p=3");
const id = "674492cd-efb8-4157-9260-111111111111";
const anchor = { startMs: 1000, endMs: 2000, text: "A cycle." };
const quote: LibrarySentence = { ...anchor, id, sourceUrl, trackId: "en", kind: "quote", translation: "一个周期。", note: "" };
const article: LibraryArticle = {
  entry: { id: "lesson", title: "Lesson", canonicalUrl: sourceUrl, kind: "video", author: "", summary: "",
    savedAtSeconds: 0, updatedAtSeconds: 0, isRead: false, isStarred: false, isArchived: false },
  content: { bodyKey: "body", resultJson: "{}" }, marks: [], markdown: "",
  metadata: { type: "video", platform: "bilibili", sourceUrl,
    video: { version: 1, platform: "bilibili", sourceUrl, identity: { part: 2 }, chapters: [{ startMs: 0, title: "Opening" }] } },
};

function prepare(base: LibraryArticle, preview?: "bilibili" | "youtube") {
  return prepareStudyMaterials(base, createReaderMediaIndex(base.metadata, base.entry.canonicalUrl), preview);
}

test("a full transcript only uses translations from its exact source, track, interval and text", () => {
  const data = {
    ...article,
    metadata: { ...article.metadata, subtitleResult: { platform: "bilibili", sourceUrl, track: { id: "en" }, cues: [
      { start: 1, duration: 1, text: anchor.text }, { start: 2, duration: 1, text: "Two cycles." },
    ] } },
    sentences: [
      { ...quote, id: "other-track", trackId: "de", translation: "Across tracks" },
      { ...quote, id: "other-end", endMs: 1999, translation: "Different interval" },
      { ...quote, id: "other-source", sourceUrl: otherPart, translation: "Another part" },
      { ...quote, id: "other-text", text: "A different cycle.", translation: "Different text" },
    ],
  };
  const before = readStudyRecords(prepare(data), emptyDocument());
  expect(before.complete).toBe(true);
  expect(before.cues.map((cue) => cue.translation)).toEqual([undefined, undefined]);
  const after = readStudyRecords(prepare({ ...data, sentences: [...data.sentences, quote] }), emptyDocument());
  expect(after.cues).toHaveLength(2);
  expect(after.cues[0]).toMatchObject({ ...anchor, sourceUrl, trackId: "en", translation: quote.translation });
  expect(after.cues[0]!.id).toBe(before.cues[0]!.id);
});

test("timed notes and vocabulary contexts supply distinct saved fragments when there is no transcript", () => {
  const round = { id: "review", question: "Why?", answer: "Because", bodyKey: "body", conversationId: "video-study", editedAtMicros: 1, sources: [] };
  const vocab = { id: "term", sourceUrl, trackId: "en", word: "cycle", meaning: "周期", translation: quote.translation, anchor };
  const records = readStudyRecords(prepare({
    ...article, sentences: [{ ...quote, kind: "note", note: "Listen again", translation: "" },
      { ...quote, id: "translated-track", trackId: "also-en", translation: "Another version" }],
    videoWords: [vocab, { ...vocab, id: "other-part", sourceUrl: otherPart },
      { ...vocab, id: "other-context", anchor: { startMs: 3000, endMs: 4000, text: "Another occurrence." } }],
    qa: [round, { ...round, id: "chat", conversationId: "other" }],
  }), emptyDocument());
  expect(records.complete).toBe(false);
  expect(records.cues.map((card) => [card.trackId, card.text, card.translation])).toEqual([
    ["en", anchor.text, quote.translation], ["also-en", anchor.text, "Another version"], ["en", "Another occurrence.", quote.translation],
  ]);
  expect(records.notes.find((card) => card.kind === "timestamp")?.note).toBe("Listen again");
  expect(records.words).toHaveLength(2);
  expect(records.chapters[0]?.text).toBe("Opening");
  expect(records.answers.map((card) => card.note)).toEqual(["Because"]);
});

test("a reader-first board write preserves the native timeline, restored word content and exact frame image", () => {
  const material = prepare(article);
  const word: StudyCard = { ...anchor, id: `word:${id}`, kind: "word", text: "cycle", sentence: anchor.text,
    meaning: "周期", language: "en", trackId: "en", translation: quote.translation, sourceUrl };
  const frame: StudyCard = { ...anchor, id: "frame:one", kind: "frame", sourceUrl, imageUrl: "data:image/png;base64,AQID", note: "At this instant" };
  const seed = initialBoardDocument(material.initial, false);
  let doc = putBoardWord(seed, word, material.initial);
  doc = putBoardWord(doc, { ...word, id: "word:retry", meaning: "a complete repetition" }, material.initial);
  doc = patchCard(doc, frame.id, { material: frame });
  const restored = decodeDocument(JSON.stringify(doc));
  expect(restored.timeline?.enabled).toBe(true);
  expect(restored.entries["video:lesson"]?.position).toEqual({ x: 0, y: 24 });
  expect(boardCards(material.initial, restored).get(word.id)?.meaning).toBe("a complete repetition");
  const records = readStudyRecords(material, restored);
  expect(records.words).toHaveLength(1);
  expect(records.words[0]).toMatchObject({ ...word, meaning: "a complete repetition" });
  expect(records.frames).toMatchObject([frame]);
  expect(videoWordOperation(word, sourceUrl, true)).toEqual({
    type: "videoWordPut", id, sourceUrl, trackId: "en", word: word.text, meaning: word.meaning,
    anchor, translation: word.translation, onBoard: true,
  });
  expect(() => videoWordOperation(word, otherPart)).toThrow();
  expect(boardStorageKey("lesson", true, "user", true)).toBe('lateron.whiteboard.v1:["preview","lesson"]');
  expect(boardStorageKey("lesson", false, "user", true)).toBe('lateron.whiteboard.v1:["user:user","lesson"]');
  expect(boardStorageKey("lesson", false, null, true)).toBeNull();
});

const previewUrl = "http://localhost:5173/preview?example=youtube";
const preview: LibraryArticle = {
  ...article, entry: { ...article.entry, id: "study-records-preview", canonicalUrl: previewUrl },
  metadata: { platformId: "youtube", kind: "video" }, sentences: [{ ...quote, sourceUrl: previewUrl }],
};

test("explicit previews supply a full example and allow editing a built-in word through the board", () => {
  expect(readStudyRecords(prepare(preview), emptyDocument()).complete).toBe(false);
  const material = prepare(preview, "youtube");
  const seed = initialBoardDocument(material.initial, true);
  const before = readStudyRecords(material, seed);
  expect(before.complete).toBe(true);
  const word = before.words[0]!;
  const saved = decodeDocument(JSON.stringify(putBoardWord(seed, { ...word, meaning: "My definition" }, material.initial)));
  const after = readStudyRecords(material, saved);
  expect(after.words).toHaveLength(before.words.length);
  expect(after.words.find((item) => item.id === word.id)?.meaning).toBe("My definition");
  expect(saved.entries[word.id]?.composition?.blocks.some((block) => block.text === "My definition")).toBe(true);
});

test("preview sentence puts, edits and deletes survive reload after migrating old note-only storage", () => {
  const key = previewNotesKey(preview.entry.id);
  const storage = new Map([[key, JSON.stringify({ marks: [], note: "Legacy", sentenceNotes: { [id]: "Earlier note" } })]]);
  const previous = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", { configurable: true, value: { localStorage: {
    getItem: (name: string) => storage.get(name) ?? null,
    setItem: (name: string, value: string) => storage.set(name, value),
  } } });
  try {
    expect(readPreviewNotes(preview).sentences?.[0]?.note).toBe("Earlier note");
    const sentence: LibrarySentence = { ...quote, sourceUrl: previewUrl, id: "dffd6f7c-86d0-461b-8ba9-63c529ead62e", kind: "note", note: "A new note", onBoard: true };
    expect(isSentence(sentence)).toBe(false);
    const save = (edit: Parameters<typeof applyPreviewEdit>[1]) => savePreviewNotes(applyPreviewEdit(readPreviewNotes(preview), edit));
    save({ type: "sentencePut", ...sentence });
    expect(readPreviewNotes(preview).sentences).toContainEqual(sentence);
    save({ type: "sentencePut", ...sentence, kind: undefined, trackId: undefined, onBoard: undefined, note: "Edited" });
    expect(readPreviewNotes(preview).sentences?.find((row) => row.id === sentence.id)).toEqual({ ...sentence, note: "Edited" });
    save({ type: "sentenceDelete", id });
    expect(readPreviewNotes(preview).sentences?.map((row) => row.id)).toEqual([sentence.id]);
  } finally {
    if (previous) Object.defineProperty(globalThis, "window", previous);
    else Reflect.deleteProperty(globalThis, "window");
  }
});
