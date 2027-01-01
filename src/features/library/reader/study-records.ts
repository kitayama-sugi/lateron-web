import { useCallback, useMemo, useState } from "react";
import { getVerifiedUserId, sessionRevision, useSessionToken, useVerifiedUserId } from "../../auth/session";
import { generateUuid, writeLibraryOperation } from "../api";
import { createAiId } from "../ai/history";
import { previewCards } from "../preview/lesson";
import type { LibraryArticle, LibraryVideoWord } from "../types";
import { compositionForCard, type BoardBlock, type BoardComposition } from "../whiteboard/blocks";
import { boardCards, boardStorageKey, initialBoardDocument, patchCard, type BoardDocument } from "../whiteboard/document";
import { boardFrames } from "../whiteboard/frames";
import { collectMaterials, frameUrl, type StudyCard } from "../whiteboard/materials";
import { timelineSubtitleCards } from "../whiteboard/timeline-materials";
import { useBoardDocument } from "../whiteboard/useBoardDocument";
import type { ReaderMediaIndex } from "./media";

type PreviewPlatform = "youtube" | "bilibili";
const wordUuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function materialId(kind: "word" | "frame", id: string) {
  return id.includes(":") ? id : `${kind}:${id}`;
}

export function prepareStudyMaterials(article: LibraryArticle, media: ReaderMediaIndex, previewPlatform?: PreviewPlatform) {
  const sourceUrl = article.entry.canonicalUrl;
  const sample = previewPlatform ? previewCards(previewPlatform, sourceUrl) : undefined;
  const material = collectMaterials(article, article.markdown, media, sample);
  const transcript = material.sourceUrl === sourceUrl
    ? sample?.cues ?? (media.canonicalUrl === sourceUrl ? timelineSubtitleCards([], material.tracks, sourceUrl) : [])
    : [];
  const initial = [...material.initial];
  if (material.sourceUrl) {
    if (article.note?.body.trim()) {
      initial.push({ id: `article-note:${article.entry.id}`, kind: "note", text: "", note: article.note.body });
    }
    for (const mark of article.marks) {
      if (!mark.hasHighlight && mark.note?.trim()) {
        initial.push({ id: `mark:${mark.id}`, kind: "highlight", text: mark.quote, note: mark.note });
      }
    }
  }
  return { ...material, initial, transcript };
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

function wordBlocks(blocks: BoardBlock[]) {
  const sentenceIndex = blocks.findIndex((block) => block.type === "text" || block.type === "quote");
  return {
    vocabulary: blocks.find((block) => block.type === "vocabulary"),
    meaning: blocks.find((block, index) => block.type === "translation" && (sentenceIndex < 0 || index < sentenceIndex)),
    sentence: blocks[sentenceIndex],
    translation: blocks.find((block, index) => block.type === "translation" && sentenceIndex >= 0 && index > sentenceIndex),
  };
}

function blockNote(blocks: BoardBlock[]) {
  return blocks.filter((block) => block.type === "note").map((block) => block.text).filter(Boolean).join("\n");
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
  material: ReturnType<typeof prepareStudyMaterials>, doc: BoardDocument, confirmedWords?: StudyCard[],
) {
  const { sourceUrl, transcript } = material;
  const cards = boardCards(confirmedWords ? [...material.initial, ...confirmedWords] : material.initial, doc);
  const fragments = new Map<string, StudyCard>();
  const notes: StudyCard[] = [];
  const words = new Map<string, StudyCard>();
  const answers: StudyCard[] = [];
  const chapters: StudyCard[] = [];

  for (const card of cards.values()) {
    if (!sourceUrl || (card.sourceUrl !== undefined && card.sourceUrl !== sourceUrl)) continue;
    const placement = doc.entries[card.id];
    const blocks = placement?.composition?.blocks;
    const sources = blocks?.filter((block) => block.type === "source");
    if (sources?.some((block) => block.url && block.url !== sourceUrl)) continue;
    const source = sources?.[0];
    const startMs = source ? source.startMs : card.startMs;
    const record = {
      ...card, sourceUrl: source?.url ?? card.sourceUrl, startMs,
      endMs: startMs !== undefined && card.endMs !== undefined && card.endMs > startMs ? card.endMs : undefined,
      note: placement?.note ?? card.note,
    };
    if (card.id.startsWith("sentence:") || card.kind === "word" || card.id.startsWith("cue:")) {
      rememberCue(fragments, card, sourceUrl);
    }
    if (card.kind === "chapter") {
      if (card.id !== "chapter:root") chapters.push(record);
      continue;
    }
    if (card.kind === "answer") answers.push(record);

    const aiBlocks = blocks?.filter((block) => block.type === "ai" && block.detail?.trim());
    for (const block of aiBlocks ?? []) {
      answers.push({ ...record, id: `answer:${JSON.stringify([card.id, block.id])}`,
        kind: "answer", text: block.text, note: block.detail });
    }
    if (!blocks && placement?.ai && placement.answer?.trim()) {
      answers.push({ ...record, kind: "answer", text: record.note ?? "", note: placement.answer });
    }

    const parts = blocks && wordBlocks(blocks);
    const vocabulary = parts?.vocabulary;
    if (card.kind === "word" || vocabulary) {
      const word = vocabulary ? {
        ...record, kind: "word" as const, text: vocabulary.text,
        meaning: parts.meaning?.text ?? vocabulary.detail, sentence: parts.sentence?.text,
        translation: parts.translation?.text,
      } : record;
      const key = wordKey(word);
      if (word.text.trim() && !words.has(key)) words.set(key, word);
    }

    if (card.kind === "note" || card.kind === "timestamp" || card.kind === "highlight") {
      const note = blocks
        ? blockNote(blocks)
        : placement?.ai ? undefined : record.note;
      const text = blocks
        ? blocks.filter((block) => block.type === "quote" || block.type === "text").map((block) => block.text).filter(Boolean).join("\n")
        : record.text;
      if (note?.trim() || (text.trim() && !vocabulary && !aiBlocks?.length)) notes.push({ ...record, text, note });
    }
  }

  // Only the captured subtitle track (or the complete public example) is a
  // transcript. A saved word's translation belongs to its exact sentence anchor.
  const cues = new Map<string, StudyCard>();
  for (const card of transcript) {
    const key = cueKey(card);
    if (!cues.has(key)) cues.set(key, { ...card, translation: fragments.get(key)?.translation || card.translation });
  }
  const frameCandidates = [...cards.values()];
  // A subtitle edited in place can acquire an image without a material snapshot.
  for (const cue of [...transcript, ...fragments.values()]) {
    if (!cards.has(cue.id) && doc.entries[cue.id]?.composition) frameCandidates.push(cue);
  }
  const frames = boardFrames(material.frames, frameCandidates, doc, sourceUrl).map((frame) => {
    const placement = doc.entries[frame.id];
    return { ...frame, note: placement?.composition ? blockNote(placement.composition.blocks) : placement?.note ?? frame.note };
  });
  return {
    cues: [...(transcript.length ? cues : fragments).values()].sort(byTime),
    complete: transcript.length > 0,
    notes: notes.sort(byTime),
    words: [...words.values()].sort(byTime),
    frames,
    chapters: chapters.sort(byTime),
    answers,
  };
}

// A word can already have a user-arranged composition. Edit its vocabulary
// and definition in place so its other blocks and their IDs survive the save.
function editWordComposition(composition: BoardComposition, card: StudyCard): BoardComposition {
  const { vocabulary, meaning } = wordBlocks(composition.blocks);
  const blocks = composition.blocks.map((block) => {
    if (block === vocabulary) return { ...block, text: card.text };
    if (block === meaning) return { ...block, text: card.meaning ?? "" };
    return block;
  });
  const index = vocabulary ? composition.blocks.indexOf(vocabulary) : 0;
  if (!vocabulary) blocks.unshift({ id: createAiId("block"), type: "vocabulary", text: card.text });
  if (!meaning && card.meaning) {
    blocks.splice(index + 1, 0, { id: createAiId("block"), type: "translation", text: card.meaning });
  }
  return { ...composition, blocks };
}

export function putBoardWord(doc: BoardDocument, card: StudyCard, initial: StudyCard[]) {
  const identity = wordKey(card);
  const sameWord = (word?: StudyCard) => word?.kind === "word" && wordKey(word) === identity;
  const original = initial.find(sameWord);
  const captured = Object.values(doc.entries).find((entry) => sameWord(entry.material))?.material;
  const id = original?.id ?? captured?.id ?? materialId("word", card.id);
  const word = { ...card, id };
  const placement = doc.entries[id];
  if (placement?.composition) {
    return patchCard(doc, id, {
      material: placement.material?.kind === "note" ? placement.material : word,
      composition: editWordComposition(placement.composition, word),
    });
  }
  // A preview's built-in terms, like synced materials, keep their source IDs.
  // The board renders edits to these original cards from their composition.
  return patchCard(doc, id, original
    ? { composition: compositionForCard(word, placement ?? {}) }
    : { material: word });
}

export function videoWordOperation(card: StudyCard, sourceUrl: string, onBoard = false): { type: "videoWordPut" } & LibraryVideoWord {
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
    anchor: { startMs, endMs, text: sentence }, translation: card.translation, onBoard,
  };
}

export function useStudyRecords(
  article: LibraryArticle, media: ReaderMediaIndex, previewPlatform?: PreviewPlatform, onChanged?: () => void,
) {
  const owner = useVerifiedUserId();
  const token = useSessionToken();
  const revision = sessionRevision();
  const entryId = article.entry.id;
  const key = boardStorageKey(entryId, !!previewPlatform, owner, !!token);
  const material = useMemo(() => prepareStudyMaterials(article, media, previewPlatform), [article, media, previewPlatform]);
  const seed = useMemo(() => initialBoardDocument(material.initial, !!previewPlatform), [material.initial, previewPlatform]);
  const { doc, update, saved } = useBoardDocument(key, seed);
  // Keep successful writes visible while the library refreshes. The next
  // article snapshot owns the result, including deletes from other clients.
  const [confirmed, setConfirmed] = useState<{ article: LibraryArticle; revision: number; words: StudyCard[] }>();
  const confirmedWords = confirmed?.article === article && confirmed.revision === revision ? confirmed.words : undefined;
  const records = useMemo(() => readStudyRecords(material, doc, confirmedWords), [material, doc, confirmedWords]);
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
      const prior = article.videoWords?.find((item) => `word:${item.id}` === word.id);
      // A vocabulary block authored on the canvas can have a board-only ID.
      const synced = !prior && doc.entries[word.id] && !wordUuid.test(word.id.replace(/^word:/, ""))
        ? { ...word, id: `word:${generateUuid()}` } : word;
      await writeLibraryOperation(entryId, videoWordOperation(synced, sourceUrl, prior?.onBoard));
      if (sessionRevision() !== revision) throw new DOMException("Session changed", "AbortError");
      if (key && owner === getVerifiedUserId() && doc.entries[id]?.composition) {
        update((value) => {
          const composition = value.entries[id]?.composition;
          return composition ? patchCard(value, id, { composition: editWordComposition(composition, word) }) : value;
        });
      }
      setConfirmed((previous) => {
        const others = previous?.article === article && previous.revision === revision
          ? previous.words.filter((row) => row.id !== synced.id) : [];
        return { article, revision, words: [...others, synced] };
      });
      onChanged?.();
    } else {
      update((value) => putBoardWord(value, word, material.initial));
    }
  }, [sourceUrl, revision, records.words, previewPlatform, token, article, doc.entries, entryId, onChanged, update, material.initial, key, owner]);

  const addFrame = useCallback((card: StudyCard) => {
    if (card.kind === "frame" && card.sourceUrl === sourceUrl && sessionRevision() === revision &&
        Number.isSafeInteger(card.startMs) && card.startMs! >= 0 && frameUrl(card.imageUrl)) {
      const id = materialId("frame", card.id);
      update((value) => patchCard(value, id, { material: { ...card, id } }));
    }
  }, [sourceUrl, revision, update]);

  return { ...records, addWord, addFrame, saved };
}
