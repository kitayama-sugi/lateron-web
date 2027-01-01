import { isStudySource, readSavedVideo } from "./saved-video";
import { ApiError } from "../../lib/api";
import * as m from "../../paraglide/messages.js";
import type {
  LibraryArticle,
  LibraryFolder,
  LibrarySentence,
  LibraryVideoWord,
  LibrarySnapshot,
  MarkColor,
  MarkStyle,
  TextBlockAnchor,
} from "./types";

import { isSentence } from "./sentences";

// The server sends numeric flags and Unix seconds (except edited_micros).
export interface SyncAnnotationDto {
  id: string;
  entry_id: string;
  body_key: string;
  quote: string;
  anchors_json: string;
  color: MarkColor;
  style: MarkStyle;
  has_highlight: 0 | 1;
  note: string;
  created_at: number;
}

export interface SyncQaRoundDto {
  id: string;
  conversation_id: string;
  body_key: string;
  question: string;
  answer: string;
  sources: { quote: string }[];
  edited_micros: number;
}

export interface SyncArticleDto {
  entry: {
    id: string;
    canonical_url: string;
    title: string;
    author: string;
    summary: string;
    cover_url: string | null;
    kind: string;
    body_revision: string;
    saved_at: number;
    updated_at: number;
    is_read: 0 | 1;
    is_starred: 0 | 1;
    is_archived: 0 | 1;
  };
  content: { entry_id: string; body_key: string; result_json: string };
  note?: { entry_id: string; body: string; edited_micros: number };
  position?: {
    entry_id: string;
    position_json: string;
    progress: number;
    updated_at: number;
  };
  sentences?: LibrarySentence[];
  videoWords?: LibraryVideoWord[];
  marks: SyncAnnotationDto[];
  qa?: SyncQaRoundDto[];
}

export interface SyncCategoryDto {
  id: string;
  name: string;
  created_at: number;
  parent_id?: string | null;
}

export interface SyncSnapshotDto {
  version: string;
  articles: SyncArticleDto[];
  folders: SyncCategoryDto[];
  tags: SyncCategoryDto[];
  entry_folders: { entry_id: string; folder_id: string }[];
  entry_tags: { entry_id: string; tag_id: string }[];
}

export interface SyncUnchangedDto { version: string }
export interface SyncWriteReceiptDto { changed: boolean }

// Only mutations issued by this web client; discriminants constrain each payload.
export type ArticleMutation =
  | ({ type: "sentencePut" } & LibrarySentence)
  | { type: "sentenceDelete"; id: string }
  | ({ type: "videoWordPut" } & LibraryVideoWord)
  | {
      type: "qaPut";
      conversation: string;
      round: string;
      bodyKey: string;
      question: string;
      answer: string;
      sources: { quote: string }[];
    }
  | { type: "flag"; field: "is_read" | "is_starred" | "is_archived"; value: boolean }
  | { type: "folder"; folder: string | null }
  | { type: "tag"; tag: string; enabled: boolean }
  | { type: "position"; block: number; text: string; fraction: number; progress: number }
  | { type: "note"; text: string }
  | { type: "highlight"; quote: string; anchors: TextBlockAnchor[]; color: MarkColor; style: MarkStyle }
  | { type: "writeThought"; quote: string; anchors: TextBlockAnchor[]; text: string }
  | { type: "unhighlight"; quote: string; anchors: TextBlockAnchor[] };
export type TaxonomyMutation =
  | { type: "folderCreate" | "folderUpdate" | "tagCreate" | "tagUpdate"; id: string; name: string; parentId?: string | null }
  | { type: "folderDelete" | "tagDelete"; id: string };

export function invalidSyncResponse(): never {
  throw new ApiError(m.api_error_invalid_response(), 502, "INVALID_RESPONSE");
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isId(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

function isFlag(value: unknown): value is 0 | 1 {
  return value === 0 || value === 1;
}

function isColor(value: unknown): value is MarkColor {
  return value === "pink" || value === "purple" || value === "blue" || value === "green" || value === "yellow";
}

function isStyle(value: unknown): value is MarkStyle {
  return value === "background" || value === "underline" || value === "wavy";
}

function isAnnotation(value: unknown): value is SyncAnnotationDto {
  return isRecord(value) && isId(value.id) && isId(value.entry_id) &&
    isId(value.body_key) && typeof value.quote === "string" &&
    typeof value.anchors_json === "string" && isColor(value.color) &&
    isStyle(value.style) && isFlag(value.has_highlight) &&
    typeof value.note === "string" && isNumber(value.created_at);
}

function isQaRound(value: unknown): value is SyncQaRoundDto {
  return isRecord(value) && isId(value.id) && isId(value.conversation_id) &&
    isId(value.body_key) && typeof value.question === "string" &&
    typeof value.answer === "string" && isNumber(value.edited_micros) &&
    Array.isArray(value.sources) && value.sources.every((source: unknown) =>
      isRecord(source) && typeof source.quote === "string");
}

function isVideoWord(value: unknown): value is LibraryVideoWord {
  if (!isRecord(value) || !isRecord(value.anchor)) return false;
  const { startMs, endMs, text } = value.anchor;
  return isId(value.id) && isId(value.word) && typeof value.meaning === "string" &&
    isId(value.sourceUrl) && isId(text) && isNumber(startMs) && isNumber(endMs) &&
    Number.isSafeInteger(startMs) && Number.isSafeInteger(endMs) && startMs >= 0 && endMs > startMs &&
    (value.trackId === undefined || typeof value.trackId === "string") &&
    (value.translation === undefined || typeof value.translation === "string") &&
    (value.onBoard === undefined || typeof value.onBoard === "boolean");
}

function isArticle(value: unknown): value is SyncArticleDto {
  if (!isRecord(value) || !isRecord(value.entry) || !isRecord(value.content)) return false;
  const { entry, content, note, position } = value;
  return isId(entry.id) && typeof entry.canonical_url === "string" &&
    typeof entry.title === "string" && typeof entry.author === "string" &&
    typeof entry.summary === "string" &&
    (entry.cover_url === null || typeof entry.cover_url === "string") &&
    typeof entry.kind === "string" && typeof entry.body_revision === "string" &&
    isNumber(entry.saved_at) && isNumber(entry.updated_at) &&
    isFlag(entry.is_read) && isFlag(entry.is_starred) && isFlag(entry.is_archived) &&
    isId(content.entry_id) && isId(content.body_key) && typeof content.result_json === "string" &&
    (note === undefined || (isRecord(note) && isId(note.entry_id) && typeof note.body === "string" && isNumber(note.edited_micros))) &&
    (position === undefined || (isRecord(position) && isId(position.entry_id) && typeof position.position_json === "string" && isNumber(position.progress) && isNumber(position.updated_at))) &&
    (value.sentences === undefined || (Array.isArray(value.sentences) && value.sentences.every(isSentence))) &&
    (value.videoWords === undefined || (Array.isArray(value.videoWords) && value.videoWords.every(isVideoWord))) &&
    Array.isArray(value.marks) && value.marks.every(isAnnotation) &&
    (value.qa === undefined || (Array.isArray(value.qa) && value.qa.every(isQaRound)));
}

function isCategory(value: unknown): value is SyncCategoryDto {
  return isRecord(value) && isId(value.id) && typeof value.name === "string" &&
    isNumber(value.created_at) &&
    (value.parent_id === undefined || value.parent_id === null || typeof value.parent_id === "string");
}

function isSnapshot(value: Record<string, unknown>): value is SyncSnapshotDto & Record<string, unknown> {
  return Array.isArray(value.articles) && value.articles.every(isArticle) &&
    Array.isArray(value.folders) && value.folders.every(isCategory) &&
    Array.isArray(value.tags) && value.tags.every(isCategory) &&
    Array.isArray(value.entry_folders) && value.entry_folders.every((row: unknown) =>
      isRecord(row) && isId(row.entry_id) && isId(row.folder_id)) &&
    Array.isArray(value.entry_tags) && value.entry_tags.every((row: unknown) =>
      isRecord(row) && isId(row.entry_id) && isId(row.tag_id));
}

function parseJson(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return invalidSyncResponse();
  }
}

function isAnchor(value: unknown): value is TextBlockAnchor {
  return isRecord(value) && isNumber(value.block) && Number.isInteger(value.block) && value.block >= 0 &&
    typeof value.text === "string" && isNumber(value.start) && Number.isInteger(value.start) && value.start >= 0 &&
    isNumber(value.end) && Number.isInteger(value.end) && value.end > value.start && value.end <= value.text.length;
}

function decodeAnchors(json: string): TextBlockAnchor[] {
  const value = parseJson(json);
  if (!Array.isArray(value) || !value.every(isAnchor)) return invalidSyncResponse();
  return value.map(({ block, text, start, end }) => ({ block, text, start, end }));
}

function normalizeArticle(raw: SyncArticleDto): LibraryArticle {
  const { entry, content, note, position } = raw;
  try {
    if (!["https:", "http:"].includes(new URL(entry.canonical_url).protocol)) return invalidSyncResponse();
  } catch {
    return invalidSyncResponse();
  }
  const metadata = parseJson(content.result_json);
  if (!isRecord(metadata)) return invalidSyncResponse();
  const video = entry.kind === "video" && isStudySource(entry.canonical_url);
  const sentences = video ? raw.sentences?.filter(s => s.sourceUrl === entry.canonical_url &&
    typeof s.trackId === "string" && (s.kind === "note" || s.kind === "quote")) : raw.sentences;
  const words = video ? raw.videoWords?.filter(w => w.sourceUrl === entry.canonical_url &&
    typeof w.trackId === "string") : raw.videoWords;
  return {
    entry: {
      id: entry.id,
      canonicalUrl: entry.canonical_url,
      title: entry.title,
      author: entry.author,
      summary: entry.summary,
      coverUrl: entry.cover_url,
      kind: entry.kind,
      bodyRevision: entry.body_revision,
      savedAtSeconds: entry.saved_at,
      updatedAtSeconds: entry.updated_at,
      isRead: entry.is_read === 1,
      isStarred: entry.is_starred === 1,
      isArchived: entry.is_archived === 1,
    },
    content: { entryId: content.entry_id, bodyKey: content.body_key, resultJson: content.result_json },
    ...(note ? { note: { entryId: note.entry_id, body: note.body, editedAtMicros: note.edited_micros } } : {}),
    ...(position ? { position: { entryId: position.entry_id, positionJson: position.position_json, progress: position.progress, updatedAtSeconds: position.updated_at } } : {}),
    ...(sentences ? { sentences: sentences.map(({ id, startMs, endMs, text, sourceUrl, translation, note, kind, trackId, onBoard }) =>
      ({ id, startMs, endMs, text, sourceUrl, translation, note, kind, trackId, onBoard })) } : {}),
    ...(words ? { videoWords: words.map(({ id, sourceUrl, word, meaning, anchor, translation, trackId, onBoard }) =>
      ({ id, sourceUrl, word, meaning, anchor: { startMs: anchor.startMs, endMs: anchor.endMs, text: anchor.text }, translation, trackId, onBoard })) } : {}),
    marks: raw.marks.map((mark) => ({
      id: mark.id,
      entryId: mark.entry_id,
      bodyKey: mark.body_key,
      quote: mark.quote,
      color: mark.color,
      style: mark.style,
      hasHighlight: mark.has_highlight === 1,
      note: mark.note,
      anchors: decodeAnchors(mark.anchors_json),
      createdAtSeconds: mark.created_at,
    })),
    ...(raw.qa ? { qa: raw.qa.map((round) => ({
      id: round.id,
      conversationId: round.conversation_id,
      bodyKey: round.body_key,
      question: round.question,
      answer: round.answer,
      sources: round.sources.map(({ quote }) => ({ quote })),
      editedAtMicros: round.edited_micros,
    })) } : {}),
    markdown: "",
    metadata,
  };
}

function normalizeCategory(row: SyncCategoryDto): LibraryFolder {
  return {
    id: row.id,
    name: row.name,
    createdAtSeconds: row.created_at,
    ...(row.parent_id !== undefined ? { parentId: row.parent_id } : {}),
  };
}

export function decodeLibrarySnapshot(value: unknown, previous?: LibrarySnapshot): LibrarySnapshot {
  if (!isRecord(value) || typeof value.version !== "string" || !value.version.trim() || value.version.length > 128) return invalidSyncResponse();
  // An unchanged receipt has no rows; preserve the immutable cache identity.
  if (Object.keys(value).every((key) => key === "version")) {
    const unchanged: SyncUnchangedDto = { version: value.version };
    if (previous && unchanged.version === previous.version) return previous;
    return invalidSyncResponse();
  }
  if (!Array.isArray(value.articles)) return invalidSyncResponse();
  const excluded = new Set<string>();
  const articles = value.articles.filter(row => {
    if (!isRecord(row) || !isRecord(row.entry) || row.entry.kind !== "video") return true;
    const url = row.entry.canonical_url;
    if (typeof url !== "string" || !isStudySource(url)) return true;
    if (isRecord(row.content) && typeof row.content.result_json === "string") {
      try {
        if (readSavedVideo(JSON.parse(row.content.result_json), url)) return true;
      } catch { /* Ignore this video, not the rest of the library. */ }
    }
    if (typeof row.entry.id === "string") excluded.add(row.entry.id);
    return false;
  });
  const snapshot = { ...value, articles };
  if (!isSnapshot(snapshot)) return invalidSyncResponse();
  return {
    version: snapshot.version,
    articles: snapshot.articles.map(normalizeArticle),
    folders: snapshot.folders.map(normalizeCategory),
    tags: snapshot.tags.map(normalizeCategory),
    entryFolders: snapshot.entry_folders.filter(row => !excluded.has(row.entry_id)).map((row) => ({ entryId: row.entry_id, folderId: row.folder_id })),
    entryTags: snapshot.entry_tags.filter(row => !excluded.has(row.entry_id)).map((row) => ({ entryId: row.entry_id, tagId: row.tag_id })),
  };
}

export function decodeWriteReceipt(value: unknown): SyncWriteReceiptDto {
  if (!isRecord(value) || typeof value.changed !== "boolean") return invalidSyncResponse();
  return { changed: value.changed };
}
