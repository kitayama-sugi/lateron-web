import { frameUrl, type StudyCard } from "./materials";
import {
  placeCard,
  patchCard,
  type BoardDocument,
  type Point,
} from "./document";

export const FRAME_SIZE = { width: 320, height: 420 };
export const FRAME_GAP = 28;

/** Only explicit frame notes qualify; covers and arbitrary illustrated notes do not. */
export function boardFrames(
  material: StudyCard[],
  cards: Iterable<StudyCard>,
  doc: BoardDocument,
  sourceUrl: string,
): StudyCard[] {
  const candidates = new Map(
    [...material, ...cards].map((card) => [card.id, card]),
  );
  const result: StudyCard[] = [];
  for (const card of candidates.values()) {
    if (card.kind !== "frame") continue;
    const composition = doc.entries[card.id]?.composition;
    const image = composition
      ? composition.blocks.find((block) => block.type === "image")?.url
      : card.imageUrl;
    const source = composition?.blocks.find((block) => block.type === "source");
    const url = source ? source.url || card.sourceUrl : card.sourceUrl;
    const startMs = source ? source.startMs : card.startMs;
    const imageUrl = frameUrl(image);
    if (
      !imageUrl ||
      url !== sourceUrl ||
      !Number.isSafeInteger(startMs) ||
      startMs! < 0
    )
      continue;
    result.push({
      ...card,
      imageUrl,
      sourceUrl: url,
      startMs,
      text: composition
        ? composition.blocks.find(
            (block) => block.type === "quote" || block.type === "text",
          )?.text || ""
        : card.text,
      translation: composition
        ? composition.blocks.find((block) => block.type === "translation")?.text
        : card.translation,
    });
  }
  return result.sort((a, b) => a.startMs! - b.startMs!);
}

/** Place only absent/stowed frames. Restoring a frame keeps its prior geometry. */
export function placeFrameGrid(
  doc: BoardDocument,
  frames: StudyCard[],
  initialIds: Set<string>,
  at: Point,
) {
  const missing = frames.filter(
    (card) =>
      doc.entries[card.id]?.hidden ||
      (!initialIds.has(card.id) && !doc.entries[card.id]?.material),
  );
  let next = doc;
  const columns = Math.min(4, missing.length);
  missing.forEach((card, index) => {
    const entry = doc.entries[card.id];
    const position = entry?.position ?? {
      x: at.x + (index % columns) * (FRAME_SIZE.width + FRAME_GAP),
      y: at.y + Math.floor(index / columns) * (FRAME_SIZE.height + FRAME_GAP),
    };
    next = patchCard(
      placeCard(next, card, position, initialIds.has(card.id)),
      card.id,
      { size: entry?.size ?? FRAME_SIZE },
    );
  });
  return { doc: next, added: missing };
}
