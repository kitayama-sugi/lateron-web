import { matchesAnnotation } from "../selection/marks";
import { readLocalValue, writeLocalValue } from "../storage";
import { isSentence } from "../sentences";
import { isRecord } from "../sync-model";
import { selectionAnchorKey } from "../reader/domAnchors";
import { MARK_COLORS, MARK_STYLES } from "../reader/highlightPreferences";
import type { ReaderEdit } from "../reader/edits";
import type { LibraryAnnotation, LibraryArticle, LibrarySentence } from "../types";

const memory = new Map<string, string>();

export function previewNotesKey(entryId: string) {
  return `lateron.public-preview.reader.v1.${entryId}`;
}

function isMark(value: unknown): value is LibraryAnnotation {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.quote === "string" &&
    typeof value.createdAtSeconds === "number" &&
    typeof value.hasHighlight === "boolean" &&
    MARK_COLORS.some((color) => color === value.color) &&
    MARK_STYLES.some((style) => style === value.style) &&
    (value.note === undefined || typeof value.note === "string") &&
    Array.isArray(value.anchors) &&
    value.anchors.length > 0 &&
    value.anchors.every(
      (anchor) =>
        isRecord(anchor) &&
        typeof anchor.text === "string" &&
        Number.isSafeInteger(anchor.block) &&
        Number.isSafeInteger(anchor.start) &&
        Number.isSafeInteger(anchor.end),
    )
  );
}

function isPreviewSentence(value: unknown, sourceUrl: string): value is LibrarySentence {
  // Preview pages can run over HTTP. Validate their exact source and the same
  // sentence shape used by sync, keeping the original preview URL for replay.
  return isRecord(value) && value.sourceUrl === sourceUrl &&
    isSentence({ ...value, sourceUrl: sourceUrl.replace(/^http:/, "https:") });
}

export function readPreviewNotes(base: LibraryArticle): LibraryArticle {
  const key = previewNotesKey(base.entry.id);
  const storage = readLocalValue(key);
  const raw = memory.get(key) ?? storage.value;
  if (!raw) return base;
  try {
    const saved: unknown = JSON.parse(raw);
    if (
      !isRecord(saved) ||
      !Array.isArray(saved.marks) ||
      !saved.marks.every(isMark) ||
      typeof saved.note !== "string"
    )
      return base;
    let sentences: LibrarySentence[] | undefined;
    if (Array.isArray(saved.sentences)) {
      sentences = saved.sentences.filter((row): row is LibrarySentence =>
        isPreviewSentence(row, base.entry.canonicalUrl));
    } else if (isRecord(saved.sentenceNotes)) {
      // Earlier previews retained the notes of surviving fixture sentence IDs.
      const notes = saved.sentenceNotes;
      sentences = base.sentences?.flatMap((row) => {
        const note = notes[row.id];
        return typeof note === "string" ? [{ ...row, note }] : [];
      });
    } else {
      return base;
    }
    return {
      ...base,
      marks: saved.marks,
      note: { body: saved.note, editedAtMicros: 0 },
      sentences,
    };
  } catch {
    return base;
  }
}

export function savePreviewNotes(article: LibraryArticle) {
  const key = previewNotesKey(article.entry.id);
  const json = JSON.stringify({
    marks: article.marks,
    note: article.note?.body ?? "",
    sentences: article.sentences ?? [],
  });
  // Only fall back to memory when browser storage is blocked or full.
  if (writeLocalValue(key, json)) memory.delete(key);
  else memory.set(key, json);
}

export function applyPreviewEdit(
  article: LibraryArticle,
  edit: ReaderEdit,
): LibraryArticle {
  if (edit.type === "note")
    return {
      ...article,
      note: { body: edit.text, editedAtMicros: Date.now() * 1000 },
    };
  if (edit.type === "sentencePut") {
    const { type, ...fields } = edit;
    const sentences = article.sentences ?? [];
    const prior = sentences.find((row) => row.id === fields.id);
    const sentence = {
      ...fields,
      kind: fields.kind ?? prior?.kind,
      trackId: fields.trackId ?? prior?.trackId,
      onBoard: fields.onBoard ?? prior?.onBoard,
    };
    return {
      ...article,
      sentences: prior
        ? sentences.map((row) => row === prior ? sentence : row)
        : [...sentences, sentence],
    };
  }
  if (edit.type === "sentenceDelete")
    return {
      ...article,
      sentences: article.sentences?.filter((row) => row.id !== edit.id),
    };

  const existing = article.marks.find((mark) => matchesAnnotation(mark, edit));
  const updated: LibraryAnnotation = {
    id: `${article.entry.id}-${selectionAnchorKey(edit.anchors)}`,
    entryId: article.entry.id,
    bodyKey: article.content.bodyKey,
    quote: edit.quote,
    anchors: edit.anchors,
    hasHighlight: false,
    color: "purple",
    style: "background",
    createdAtSeconds: Math.floor(Date.now() / 1000),
    ...existing,
  };
  if (edit.type === "highlight") {
    updated.hasHighlight = true;
    updated.color = edit.color;
    updated.style = edit.style;
  } else if (edit.type === "unhighlight") {
    updated.hasHighlight = false;
  } else {
    updated.note = edit.text;
  }
  const marks = article.marks.filter((mark) => mark !== existing);
  if (updated.hasHighlight || updated.note?.trim()) marks.push(updated);
  return { ...article, marks };
}
