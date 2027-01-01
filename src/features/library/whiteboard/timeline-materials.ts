import type { ReaderSubtitle } from "../reader/subtitles";
import { combineCues, trackCards, type StudyCard } from "./materials";

const normalize = (text: string) => text.replace(/\s+/g, " ").trim();
const cueKey = (card: StudyCard) => JSON.stringify([card.startMs, normalize(card.text)]);

/** Align only saved translations of the same sentence, never neighboring quotes. */
export function timelineSubtitleCards(
  baseCues: StudyCard[],
  tracks: ReaderSubtitle[],
  sourceUrl: string,
): StudyCard[] {
  const saved = baseCues.filter((card) =>
    card.sourceUrl === sourceUrl && Number.isSafeInteger(card.startMs) &&
    card.startMs! >= 0 && card.text.trim(),
  );
  const primary = tracks.find((track) => track.cues?.length);
  if (!primary?.cues) return combineCues(saved);
  const byCue = new Map(saved.map((card) => [cueKey(card), card]));
  return trackCards(primary, primary.cues, sourceUrl).map((card) => {
    const match = byCue.get(cueKey(card));
    return match ? {
      ...card,
      id: match.id,
      translation: match.translation || card.translation,
    } : card;
  });
}
