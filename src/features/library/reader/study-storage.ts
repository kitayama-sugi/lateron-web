import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { readLocalValue, writeLocalValue } from "../storage";
import { frameUrl, type StudyCard } from "./study-materials";

export function studyStorageKey(entryId: string, preview: boolean, owner: string | null, hasSession: boolean) {
  const scope = preview ? "preview" : owner ? `user:${owner}`
    : !hasSession && import.meta.env?.DEV ? "dev-preview" : null;
  return scope && `lateron.reader.study.v1:${JSON.stringify([scope, entryId])}`;
}

function isLocalCard(value: unknown): value is StudyCard {
  if (!value || typeof value !== "object") return false;
  const card = value as Record<string, unknown>;
  if (typeof card.id !== "string" || typeof card.text !== "string" ||
      typeof card.sourceUrl !== "string" || typeof card.startMs !== "number" ||
      !Number.isSafeInteger(card.startMs) || card.startMs < 0) return false;
  if (card.endMs !== undefined && (typeof card.endMs !== "number" || !Number.isSafeInteger(card.endMs))) return false;
  for (const key of ["note", "translation", "meaning", "language", "sentence", "trackId"]) {
    if (card[key] !== undefined && typeof card[key] !== "string") return false;
  }
  return card.kind === "word" ? typeof card.sentence === "string" && typeof card.trackId === "string"
    : card.kind === "frame" && Boolean(frameUrl(card.imageUrl));
}

export function readLocalStudyCards(key: string | null): StudyCard[] {
  const raw = key && readLocalValue(key).value;
  return decodeStoredCards(raw);
}

function decodeStoredCards(raw: string | null): StudyCard[] {
  if (!raw) return [];
  try {
    const cards: unknown = JSON.parse(raw);
    return Array.isArray(cards) ? cards.filter(isLocalCard) : [];
  } catch {
    return [];
  }
}

function mergeCards(cards: StudyCard[], edits: StudyCard[]) {
  return [...new Map([...cards, ...edits].map(card => [card.id, card])).values()];
}

export function useLocalStudyCards(key: string | null, entryId: string, revision: number) {
  const [cards, setCards] = useState(() => readLocalStudyCards(key));
  const [saved, setSaved] = useState(true);
  const current = useRef({ key, entryId, revision, cards, pending: [] as StudyCard[] });

  const persist = useCallback((edits: StudyCard[]) => {
    const state = current.current;
    const latest = key ? readLocalValue(key) : undefined;
    const base = latest?.ok ? decodeStoredCards(latest.value) : state.cards;
    const pending = mergeCards(state.pending, edits);
    const next = mergeCards(base, pending);
    const ok = Boolean(key && writeLocalValue(key, JSON.stringify(next)));
    current.current = { key, entryId, revision, cards: next, pending: ok ? [] : pending };
    setCards(next);
    setSaved(ok);
  }, [key, entryId, revision]);

  useLayoutEffect(() => {
    const previous = current.current;
    if (previous.key === key && previous.entryId === entryId && previous.revision === revision) return;
    if (!previous.key && key && previous.entryId === entryId && previous.revision === revision && previous.pending.length) {
      persist([]);
      return;
    }
    const next = readLocalStudyCards(key);
    current.current = { key, entryId, revision, cards: next, pending: [] };
    setCards(next);
    setSaved(true);
  }, [key, entryId, revision, persist]);

  useEffect(() => {
    function sync(event: StorageEvent) {
      if (!key || (event.key !== key && event.key !== null)) return;
      const state = current.current;
      if (state.key !== key) return;
      const next = mergeCards(readLocalStudyCards(key), state.pending);
      current.current = { ...state, cards: next };
      setCards(next);
    }
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [key]);

  const put = useCallback((card: StudyCard) => persist([card]), [persist]);
  return { cards, put, saved };
}
