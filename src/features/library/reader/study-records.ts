import { useCallback, useMemo, useState } from "react";
import { sessionRevision, useSessionToken, useVerifiedUserId } from "../../auth/session";
import { generateUuid, writeLibraryOperation } from "../api";
import type { LibraryArticle, LibraryVideoWord } from "../types";
import { prepareStudyMaterials, frameUrl, type StudyCard } from "./study-materials";
import { studyStorageKey, useLocalStudyCards } from "./study-storage";
export { prepareStudyMaterials } from "./study-materials";
import type { ReaderMediaIndex } from "./media";

type PreviewPlatform = "youtube" | "bilibili";
const wordUuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function materialId(kind: "word" | "frame", id: string) {
  return id.includes(":") ? id : `${kind}:${id}`;
}

function byTime(a: StudyCard, b: StudyCard) {
  return (a.startMs ?? Infinity) - (b.startMs ?? Infinity);
}

function cueKey(card: StudyCard, text = card.text) {
  return JSON.stringify([card.sourceUrl, card.trackId, card.startMs, card.endMs, text]);
}

function wordKey(card: StudyCard) {
  return JSON.stringify([card.sourceUrl, card.trackId, card.startMs, card.endMs, card.sentence, card.text.trim().normalize("NFC").toLowerCase()]);
}

function rememberCue(fragments: Map<string, StudyCard>, card: StudyCard, sourceUrl: string) {
  const text = card.kind === "word" ? card.sentence : card.text;
  if (card.sourceUrl !== sourceUrl || typeof card.trackId !== "string" || !text?.trim() ||
      !Number.isSafeInteger(card.startMs) || card.startMs! < 0) return;
  const key = cueKey(card, text);
  const previous = fragments.get(key);
  if (previous) {
    if (!previous.translation && card.translation) fragments.set(key, { ...previous, translation: card.translation });
  } else {
    fragments.set(key, {
      id: card.id.startsWith("cue:") ? card.id : `cue:${card.id}`,
      kind: "frame", text, sourceUrl, trackId: card.trackId, language: card.language,
      startMs: card.startMs, endMs: card.endMs, translation: card.translation,
    });
  }
}

export function readStudyRecords(
  material: ReturnType<typeof prepareStudyMaterials>, local: StudyCard[] = [], confirmedWords: StudyCard[] = [],
) {
  const { sourceUrl, transcript } = material;
  const cards = new Map([...material.initial, ...local, ...confirmedWords].map(card => [card.id, card]));
  const fragments = new Map<string, StudyCard>();
  const notes: StudyCard[] = [];
  const words = new Map<string, StudyCard>();
  const answers: StudyCard[] = [];
  const chapters: StudyCard[] = [];
  const frames: StudyCard[] = [];

  for (const card of cards.values()) {
    if (!sourceUrl || (card.sourceUrl !== undefined && card.sourceUrl !== sourceUrl)) continue;
    if (card.id.startsWith("sentence:") || card.kind === "word") rememberCue(fragments, card, sourceUrl);
    switch (card.kind) {
      case "chapter": chapters.push(card); break;
      case "answer": answers.push(card); break;
      case "word":
        if (card.text.trim()) words.set(wordKey(card), card);
        break;
      case "frame": {
        const imageUrl = frameUrl(card.imageUrl);
        if (card.sourceUrl === sourceUrl && Number.isSafeInteger(card.startMs) && card.startMs! >= 0 && imageUrl) {
          frames.push({ ...card, imageUrl });
        }
        break;
      }
      default:
        if (card.text.trim() || card.note?.trim()) notes.push(card);
    }
  }

  // Only the captured subtitle track (or the complete public example) is a
  // transcript. A saved word's translation belongs to its exact sentence anchor.
  const cues = new Map<string, StudyCard>();
  for (const card of transcript) {
    const key = cueKey(card);
    if (!cues.has(key)) cues.set(key, { ...card, translation: fragments.get(key)?.translation || card.translation });
  }
  return {
    cues: [...(transcript.length ? cues : fragments).values()].sort(byTime),
    complete: transcript.length > 0,
    notes: notes.sort(byTime),
    words: [...words.values()].sort(byTime),
    frames: frames.sort(byTime),
    chapters: chapters.sort(byTime),
    answers,
  };
}

export function videoWordOperation(card: StudyCard, sourceUrl: string): { type: "videoWordPut" } & LibraryVideoWord {
  const id = card.id.replace(/^word:/, "");
  const { startMs, endMs, sentence, trackId } = card;
  if (card.kind !== "word" || card.sourceUrl !== sourceUrl || !card.text.trim() ||
      typeof trackId !== "string" || !sentence?.trim() ||
      startMs === undefined || !Number.isSafeInteger(startMs) || startMs < 0 ||
      endMs === undefined || !Number.isSafeInteger(endMs) || endMs <= startMs ||
      !wordUuid.test(id)) {
    throw new TypeError("Invalid saved video word");
  }
  return {
    type: "videoWordPut", id, sourceUrl, trackId, word: card.text.trim(), meaning: card.meaning ?? "",
    anchor: { startMs, endMs, text: sentence }, translation: card.translation,
  };
}

export function useStudyRecords(
  article: LibraryArticle, media: ReaderMediaIndex, previewPlatform?: PreviewPlatform, onChanged?: () => void,
) {
  const owner = useVerifiedUserId();
  const token = useSessionToken();
  const revision = sessionRevision();
  const entryId = article.entry.id;
  const key = studyStorageKey(entryId, !!previewPlatform, owner, !!token);
  const material = useMemo(() => prepareStudyMaterials(article, media, previewPlatform), [article, media, previewPlatform]);
  const { cards, put, saved } = useLocalStudyCards(key, entryId, revision);
  // Keep successful writes visible while the library refreshes. The next
  // article snapshot owns the result, including deletes from other clients.
  const [confirmed, setConfirmed] = useState<{ article: LibraryArticle; revision: number; words: StudyCard[] }>();
  const confirmedWords = confirmed?.article === article && confirmed.revision === revision ? confirmed.words : undefined;
  const records = useMemo(() => readStudyRecords(material, cards, confirmedWords), [material, cards, confirmedWords]);
  const { sourceUrl } = material;

  const addWord = useCallback(async (card: StudyCard) => {
    if (sessionRevision() !== revision) throw new DOMException("Session changed", "AbortError");
    if (card.sourceUrl !== sourceUrl || card.kind !== "word") throw new TypeError("Invalid saved video word");
    const identity = wordKey(card);
    const existing = records.words.find((word) => wordKey(word) === identity);
    const requestedId = materialId("word", card.id);
    const id = existing?.id ?? (records.words.some((word) => word.id === requestedId)
      ? `word:${generateUuid()}` : requestedId);
    const word = { ...card, id };
    if (!previewPlatform && token) {
      await writeLibraryOperation(entryId, videoWordOperation(word, sourceUrl));
      if (sessionRevision() !== revision) throw new DOMException("Session changed", "AbortError");
      setConfirmed((previous) => {
        const others = previous?.article === article && previous.revision === revision
          ? previous.words.filter((row) => row.id !== word.id) : [];
        return { article, revision, words: [...others, word] };
      });
      onChanged?.();
    } else {
      put(word);
    }
  }, [sourceUrl, revision, records.words, previewPlatform, token, article, entryId, onChanged, put]);

  const addFrame = useCallback((card: StudyCard) => {
    if (card.kind === "frame" && card.sourceUrl === sourceUrl && sessionRevision() === revision &&
        Number.isSafeInteger(card.startMs) && card.startMs! >= 0 && frameUrl(card.imageUrl)) {
      const id = materialId("frame", card.id);
      put({ ...card, id });
    }
  }, [sourceUrl, revision, put]);

  return { ...records, addWord, addFrame, saved };
}
