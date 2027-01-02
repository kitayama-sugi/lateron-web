import type { StudyCard } from "./study-materials";

function precedingCue(cues: readonly StudyCard[], ms: number) {
  let lo = 0;
  let hi = cues.length;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if ((cues[mid].startMs ?? Infinity) <= ms) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}

export function cueAtTime(cues: readonly StudyCard[], ms: number | null) {
  if (ms === null || !Number.isFinite(ms)) return;
  const cue = cues[precedingCue(cues, ms)];
  if (cue && (cue.endMs === undefined || ms < cue.endMs)) return cue;
}

function annotationIndex(cues: readonly StudyCard[], card: StudyCard) {
  if (!cues.length) return -1;
  if (card.startMs !== undefined && Number.isFinite(card.startMs)) {
    // Keep captures between cues beside the preceding sentence, including
    // captures before the first or after the last cue. Do not drop material
    // just because the player was paused in a gap between subtitles.
    return Math.max(0, precedingCue(cues, card.startMs));
  }
  const quote = (card.kind === "word" ? card.sentence : card.text)?.trim();
  if (!quote) return -1;
  const matching = cues.flatMap((cue, index) =>
    cue.text.includes(quote) || cue.translation?.includes(quote) ? [index] : [],
  );
  // Untimed thoughts belong beside a sentence only when the quote is unique.
  return matching.length === 1 ? matching[0] : -1;
}

interface Marginalia {
  frames: StudyCard[];
  notes: StudyCard[];
}

export function arrangeStudyTranscript(
  cues: readonly StudyCard[],
  frames: readonly StudyCard[],
  words: readonly StudyCard[],
  notes: readonly StudyCard[],
) {
  const rows = cues.map((cue) => ({
    cue,
    frames: [] as StudyCard[],
    notes: [] as StudyCard[],
  }));
  const unanchored: Marginalia = { frames: [], notes: [] };
  const margin = (card: StudyCard): Marginalia =>
    rows[annotationIndex(cues, card)] ?? unanchored;

  for (const frame of frames) {
    const row = margin(frame);
    row.frames.push(frame);
  }
  for (const word of words) margin(word).notes.push(word);
  for (const note of notes) {
    // Saved sentences are cards in their own right; an unannotated body
    // highlight, by contrast, is already represented by the transcript.
    if (
      note.kind !== "highlight" ||
      note.id.startsWith("sentence:") ||
      note.note?.trim()
    )
      margin(note).notes.push(note);
  }
  return { rows, unanchored };
}

export function studyStackCards(items: readonly StudyCard[]) {
  const cards = new Map<string, StudyCard>();
  for (const card of items) {
    if (!cards.has(card.id)) cards.set(card.id, card);
  }
  return [...cards.values()];
}
