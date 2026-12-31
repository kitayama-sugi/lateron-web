import { formatSentenceTime, sentencePlaybackUrl } from "../src/features/library/sentences";
import { afterEach, beforeEach, expect, expectTypeOf, test } from "bun:test";
import { createLibraryLoader, loadLibrary, saveThought, setEntryFlag, writeLibraryOperation } from "../src/features/library/api";
import { setSessionToken } from "../src/features/auth/session";
import { buildLibraryIndex, filterArticles } from "../src/features/library/model";
import type { LibraryAnnotation, LibraryEntry, LibrarySnapshot } from "../src/features/library/types";

// Wire fixture follows server routes/library/{article,collections}.ts, not UI models.
const key = `p1:${"a".repeat(64)}`;
const seconds = 1700000123;
const micros = 1700000123456789;
const anchor = { block: 0, text: "Hello world", start: 0, end: 5 };
const wire = () => ({
  version: "v1",
  articles: [{
    entry: { id: "entry", canonical_url: "https://example.org/article", title: "Hello", author: "Author", summary: "Summary", cover_url: null, kind: "article", body_revision: "revision", saved_at: seconds, updated_at: seconds + 1, is_read: 0, is_starred: 1, is_archived: 0 },
    content: { entry_id: "entry", body_key: key, result_json: '{"schemaVersion":1,"canonicalUrl":"https://example.org/article","extra":{"kept":true}}' },
    note: { entry_id: "entry", body: "Note", edited_micros: micros },
    position: { entry_id: "entry", position_json: '{"version":1,"block":0,"progress":0.5}', progress: 0.5, updated_at: seconds + 2 },
    marks: [{ id: "mark", entry_id: "entry", body_key: key, quote: "Hello", color: "purple", style: "underline", has_highlight: 1, note: "Thought", anchors_json: JSON.stringify([anchor]), created_at: seconds + 3 }],
    qa: [{ id: "round", conversation_id: "conversation", body_key: key, question: "Why?", answer: "Because", sources: [{ quote: "Hello" }], edited_micros: micros + 1 }],
  }],
  folders: [{ id: "folder", name: "Reading", parent_id: null, created_at: seconds }],
  tags: [{ id: "tag", name: "Topic", created_at: seconds }],
  entry_folders: [{ entry_id: "entry", folder_id: "folder" }],
  entry_tags: [{ entry_id: "entry", tag_id: "tag" }],
});
let response: unknown;
const calls: unknown[] = [];
const originalFetch = globalThis.fetch;
const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
beforeEach(() => {
  Object.defineProperty(globalThis, "window", { configurable: true, value: { location: { href: "http://localhost/en" } } });
  setSessionToken("naming-test");
  response = wire();
  calls.length = 0;
  globalThis.fetch = (async (_url, init) => {
    const request = JSON.parse(String(init?.body));
    calls.push(request);
    return Response.json({ data: request.reader ? response : { changed: true } });
  }) as typeof fetch;
});
afterEach(() => {
  setSessionToken(null);
  globalThis.fetch = originalFetch;
  if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow);
  else Reflect.deleteProperty(globalThis, "window");
});

test("valid server wire normalizes without losing fields or changing time units", async () => {
  const snapshot = await loadLibrary();
  const article = snapshot.articles[0]!;
  expect(article.entry).toEqual({ id: "entry", canonicalUrl: "https://example.org/article", title: "Hello", author: "Author", summary: "Summary", coverUrl: null, kind: "article", bodyRevision: "revision", savedAtSeconds: seconds, updatedAtSeconds: seconds + 1, isRead: false, isStarred: true, isArchived: false });
  expect(article.content).toEqual({ entryId: "entry", bodyKey: key, resultJson: wire().articles[0]!.content.result_json });
  expect(article.note).toEqual({ entryId: "entry", body: "Note", editedAtMicros: micros });
  expect(article.position).toEqual({ entryId: "entry", positionJson: wire().articles[0]!.position.position_json, progress: 0.5, updatedAtSeconds: seconds + 2 });
  expect(article.marks[0]).toEqual({ id: "mark", entryId: "entry", bodyKey: key, quote: "Hello", color: "purple", style: "underline", hasHighlight: true, note: "Thought", anchors: [anchor], createdAtSeconds: seconds + 3 });
  expect(article.qa).toEqual([{ id: "round", conversationId: "conversation", bodyKey: key, question: "Why?", answer: "Because", sources: [{ quote: "Hello" }], editedAtMicros: micros + 1 }]);
  expect(article.metadata.extra).toEqual({ kept: true });
  expect(snapshot.folders).toEqual([{ id: "folder", name: "Reading", parentId: null, createdAtSeconds: seconds }]);
  expect(snapshot.tags).toEqual([{ id: "tag", name: "Topic", createdAtSeconds: seconds }]);
  expect(snapshot.entryFolders).toEqual([{ entryId: "entry", folderId: "folder" }]);
  expect(snapshot.entryTags).toEqual([{ entryId: "entry", tagId: "tag" }]);
  expect(JSON.stringify(snapshot)).not.toContain('"entry_id"');
  expectTypeOf<LibraryEntry["isRead"]>().toEqualTypeOf<boolean>();
  expectTypeOf<LibraryEntry["isStarred"]>().toEqualTypeOf<boolean>();
  expectTypeOf<LibraryEntry["isArchived"]>().toEqualTypeOf<boolean>();
  expectTypeOf<LibraryAnnotation["hasHighlight"]>().toEqualTypeOf<boolean>();
  expectTypeOf<LibrarySnapshot["entryFolders"][number]>().toEqualTypeOf<{ entryId: string; folderId: string }>();
});

test("numeric zero flags normalize to false, one flags to true", async () => {
  const raw = wire();
  raw.articles[0]!.entry.is_read = 1;
  raw.articles[0]!.entry.is_starred = 0;
  raw.articles[0]!.entry.is_archived = 1;
  raw.articles[0]!.marks[0]!.has_highlight = 0;
  response = raw;
  const article = (await loadLibrary()).articles[0]!;
  expect([article.entry.isRead, article.entry.isStarred, article.entry.isArchived, article.marks[0]!.hasHighlight]).toEqual([true, false, true, false]);
});

for (const flag of [2, -1, "1", true, null, undefined]) {
  test(`non-wire flag is rejected rather than coerced: ${String(flag)}`, async () => {
    const raw = wire();
    response = { ...raw, articles: [{ ...raw.articles[0], entry: { ...raw.articles[0]!.entry, is_read: flag } }] };
    await expect(loadLibrary()).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
    response = { ...raw, articles: [{ ...raw.articles[0], marks: [{ ...raw.articles[0]!.marks[0], has_highlight: flag }] }] };
    await expect(loadLibrary()).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
  });
}

test("taxonomy aliases are not guessed and wire cannot invent presentation settings", async () => {
  const raw = wire();
  response = { ...raw, folders: [{ folder_id: "folder", title: "Legacy", created_at: seconds }] };
  await expect(loadLibrary()).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
  response = { ...raw, entry_tags: [{ entryId: "entry", tagId: "tag" }] };
  await expect(loadLibrary()).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
  response = { ...raw, folders: [{ ...raw.folders[0], color: "red", sort_order: 99, title: "Ignored" }] };
  expect((await loadLibrary()).folders).toEqual([{ id: "folder", name: "Reading", parentId: null, createdAtSeconds: seconds }]);
});

test("flag mutation maps only at API boundary and thoughts omit unused writer", async () => {
  await setEntryFlag("entry", "isRead", true);
  await setEntryFlag("entry", "isStarred", false);
  await setEntryFlag("entry", "isArchived", true);
  await saveThought("entry", "Hello", [anchor], "Thought");
  expect(calls.slice(0, 3).map((call) => (call as { operation: { field: string } }).operation.field)).toEqual(["is_read", "is_starred", "is_archived"]);
  expect(JSON.stringify(calls)).not.toContain('"writer"');
});

test("cancelled decode keeps immutable snapshot/article/index and search cache baseline", async () => {
  const loader = createLibraryLoader();
  const first = await loader();
  const index = buildLibraryIndex(first);
  const options = { filter: "all", search: "topic", sort: "newest" } as const;
  expect(filterArticles(first.articles, index, options)).toEqual(first.articles);
  const controller = new AbortController();
  const transport = globalThis.fetch;
  globalThis.fetch = (async () => {
    controller.abort();
    return Response.json({ data: { ...wire(), version: "v2" } });
  }) as typeof fetch;
  await expect(loader(controller.signal)).rejects.toMatchObject({ name: "AbortError" });
  globalThis.fetch = transport;
  response = { version: "v1" };
  const unchanged = await loader();
  expect(unchanged).toBe(first);
  expect(unchanged.articles[0]).toBe(first.articles[0]);
  expect(filterArticles(unchanged.articles, index, options)[0]).toBe(first.articles[0]);
});

test("open article kinds and optional sections retain protocol semantics", async () => {
  const raw = wire();
  const article = raw.articles[0]!;
  const optionalFree = {
    entry: { ...article.entry, kind: "platform-specific-kind" },
    content: article.content,
    marks: [],
  };
  response = { ...raw, articles: [optionalFree] };
  const before = JSON.stringify(response);
  const normalized = (await loadLibrary()).articles[0]!;
  expect(normalized.entry.kind).toBe("platform-specific-kind");
  expect(normalized.note).toBeUndefined();
  expect(normalized.position).toBeUndefined();
  expect(normalized.qa).toBeUndefined();
  expect(normalized.marks).toEqual([]);
  expect(JSON.stringify(response)).toBe(before);
});

test("nested required DTO fields are validated, not asserted from JSON", async () => {
  const raw = wire();
  const article = raw.articles[0]!;
  for (const invalid of [
    { ...article, content: { ...article.content, entry_id: undefined } },
    { ...article, entry: { ...article.entry, updated_at: "1700000124" } },
    { ...article, entry: { ...article.entry, cover_url: 17 } },
    { ...article, note: { ...article.note, edited_micros: "1700000123456789" } },
    { ...article, position: { ...article.position, position_json: {} } },
    { ...article, qa: [{ ...article.qa[0], sources: [{ quote: 17 }] }] },
    { ...article, marks: [{ ...article.marks[0], created_at: null }] },
  ]) {
    response = { ...raw, articles: [invalid] };
    await expect(loadLibrary()).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
  }
  response = { ...raw, tags: [{ ...raw.tags[0], created_at: "1700000123" }] };
  await expect(loadLibrary()).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
});

test("an unsupported video and its links are excluded without breaking the article snapshot", async () => {
  const raw = wire();
  const legacy = { ...raw.articles[0], entry: { ...raw.articles[0]!.entry, id: "old", kind: "video",
    canonical_url: "https://www.youtube.com/watch?v=abcDEF12345" },
    content: { entry_id: "old", body_key: key, result_json: '{"extra":{"youtube":{}}}' } };
  response = { ...raw, articles: [legacy, ...raw.articles],
    entry_tags: [...raw.entry_tags, { entry_id: "old", tag_id: "tag" }] };
  const snapshot = await loadLibrary();
  expect(snapshot.articles.map(row => row.entry.id)).toEqual(["entry"]);
  expect(snapshot.entryTags).toEqual([{ entryId: "entry", tagId: "tag" }]);
});

const sentence = {
  id: "4906971a-93dc-51b8-9469-fd880aa90b4b", startMs: 61234, endMs: 63999,
  sourceUrl: "https://www.bilibili.com/video/BV17x411w7KC/?p=3&t=9", text: "Hello", translation: "", note: "",
};

test("reads optional saved sentences and writes flat sentence operations with their stable ID", async () => {
  const raw = wire();
  expect((await loadLibrary()).articles[0]!.sentences).toBeUndefined();
  response = { ...raw, articles: [{ ...raw.articles[0], sentences: [sentence] }] };
  const saved = (await loadLibrary()).articles[0]!.sentences![0]!;
  expect(saved).toEqual(sentence);
  await writeLibraryOperation("entry", { type: "sentencePut", ...saved, note: "Listen again" });
  await writeLibraryOperation("entry", { type: "sentenceDelete", id: saved.id });
  expect(calls.slice(-2)).toEqual([
    { operation: { entry: "entry", time: expect.any(Number), type: "sentencePut", ...sentence, note: "Listen again" } },
    { operation: { entry: "entry", time: expect.any(Number), type: "sentenceDelete", id: sentence.id } },
  ]);
});

test("validates sentence intervals, playback destinations and required fields", async () => {
  const raw = wire();
  for (const invalid of [{ startMs: -1 }, { startMs: 0.5 }, { endMs: sentence.startMs },
    { endMs: Number.MAX_SAFE_INTEGER + 1 }, { id: "unstable" }, { note: null }, { translation: 9 },
    { sourceUrl: "http://www.youtube.com/watch?v=abcDEF12345" },
    { sourceUrl: "https://user:pass@www.youtube.com/watch?v=abcDEF12345" }]) {
    response = { ...raw, articles: [{ ...raw.articles[0], sentences: [{ ...sentence, ...invalid }] }] };
    await expect(loadLibrary()).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
  }
});

test("keeps sentences from other HTTPS sources while restricting replay to video pages", async () => {
  const raw = wire();
  for (const sourceUrl of ["https://www.youtube.com/redirect?q=elsewhere",
    "https://www.bilibili.com.evil.test/video/BV17x411w7KC/", "https://other.example:8080/video"]) {
    const saved = { ...sentence, sourceUrl };
    response = { ...raw, articles: [{ ...raw.articles[0], sentences: [saved] }] };
    expect((await loadLibrary()).articles[0]!.sentences).toEqual([saved]);
    expect(sentencePlaybackUrl(sourceUrl, sentence.startMs)).toBeUndefined();
  }
});

test("replays the saved video and part with a whole-second native seek and exact extension cue", () => {
  expect(sentencePlaybackUrl("https://m.bilibili.com/bangumi/play/ss123", 0)).toBe(
    "https://www.bilibili.com/bangumi/play/ss123?t=0#lateron-cue=0");
  expect(formatSentenceTime(sentence.startMs)).toBe("1:01.234");
  expect(sentencePlaybackUrl(sentence.sourceUrl, sentence.startMs)).toBe(
    "https://www.bilibili.com/video/BV17x411w7KC/?p=3&t=61#lateron-cue=61234");
  expect(sentencePlaybackUrl("https://www.youtube.com/watch?v=abcDEF12345&start=99", 999)).toBe(
    "https://www.youtube.com/watch?v=abcDEF12345&t=0#lateron-cue=999");
});
