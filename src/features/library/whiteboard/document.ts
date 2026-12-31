import type { StudyCard } from "./materials";
import { frameUrl } from "./materials";

export interface Point {
  x: number;
  y: number;
}
export interface Link {
  source: string;
  target: string;
}
export interface Placement {
  position?: Point;
  hidden?: boolean;
  note?: string;
  ai?: boolean;
  answer?: string;
  example?: boolean;
  // Only new memos and cues explicitly taken from a subtitle track need a snapshot.
  material?: StudyCard;
}
export interface BoardDocument {
  entries: Record<string, Placement>;
  links: Link[];
  viewport?: Point & { zoom: number };
}

export function emptyDocument(): BoardDocument {
  return { entries: {}, links: [] };
}

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function point(value: unknown): value is Point {
  return object(value) && Number.isFinite(value.x) && Number.isFinite(value.y);
}

function restoreMaterial(id: string, raw: unknown): StudyCard | undefined {
  if (
    !object(raw) ||
    raw.id !== id ||
    typeof raw.text !== "string" ||
    (raw.kind !== "note" && raw.kind !== "frame")
  )
    return;
  return {
    id,
    kind: raw.kind,
    text: raw.text,
    startMs:
      typeof raw.startMs === "number" &&
      Number.isSafeInteger(raw.startMs) &&
      raw.startMs >= 0
        ? raw.startMs
        : undefined,
    sourceUrl: typeof raw.sourceUrl === "string" ? raw.sourceUrl : undefined,
    translation:
      typeof raw.translation === "string" ? raw.translation : undefined,
    note: typeof raw.note === "string" ? raw.note : undefined,
    imageUrl: frameUrl(raw.imageUrl),
  };
}

export function decodeDocument(raw: string | null): BoardDocument {
  const result = emptyDocument();
  if (!raw) return result;
  try {
    const value: unknown = JSON.parse(raw);
    if (!object(value) || !object(value.entries) || !Array.isArray(value.links))
      return result;
    for (const [id, row] of Object.entries(value.entries)) {
      if (!id.includes(":") || !object(row)) continue;
      result.entries[id] = {
        material: restoreMaterial(id, row.material),
        position: point(row.position) ? row.position : undefined,
        hidden: row.hidden === true,
        ai: row.ai === true,
        example: row.example === true,
        note: typeof row.note === "string" ? row.note : undefined,
        answer: typeof row.answer === "string" ? row.answer : undefined,
      };
    }
    result.links = value.links.filter(
      (link): link is Link =>
        object(link) &&
        typeof link.source === "string" &&
        typeof link.target === "string" &&
        link.source !== link.target,
    );
    const view = value.viewport;
    if (
      object(view) &&
      point(view) &&
      typeof view.zoom === "number" &&
      view.zoom >= 0.2 &&
      view.zoom <= 2
    ) {
      result.viewport = { x: view.x, y: view.y, zoom: view.zoom };
    }
    return result;
  } catch {
    return result;
  }
}

export function patchCard(
  doc: BoardDocument,
  id: string,
  patch: Placement,
): BoardDocument {
  return {
    ...doc,
    entries: { ...doc.entries, [id]: { ...doc.entries[id], ...patch } },
  };
}

export function hideCards(doc: BoardDocument, ids: string[]): BoardDocument {
  const entries = { ...doc.entries };
  for (const id of ids) entries[id] = { ...entries[id], hidden: true };
  return { ...doc, entries };
}

export function placeCard(
  doc: BoardDocument,
  card: StudyCard,
  position: Point,
  fromCollection: boolean,
) {
  return patchCard(doc, card.id, {
    position,
    hidden: false,
    ...(fromCollection ? {} : { material: card }),
  });
}

export function linkId(link: Link) {
  return JSON.stringify([link.source, link.target]);
}

export function connectCards(
  doc: BoardDocument,
  source: string,
  target: string,
): BoardDocument {
  if (
    source === target ||
    doc.links.some((link) => link.source === source && link.target === target)
  )
    return doc;
  return { ...doc, links: [...doc.links, { source, target }] };
}

export function boardCards(initial: StudyCard[], doc: BoardDocument) {
  const result = new Map(initial.map((card) => [card.id, card]));
  for (const entry of Object.values(doc.entries)) {
    if (entry.material && !result.has(entry.material.id))
      result.set(entry.material.id, entry.material);
  }
  return result;
}

export function linkedCards(
  id: string,
  cards: Map<string, StudyCard>,
  doc: BoardDocument,
) {
  const peers = new Set<string>();
  for (const { source, target } of doc.links) {
    if (target === id) peers.add(source);
    if (source === id) peers.add(target);
  }
  return [...peers].flatMap((peer) => {
    const card = cards.get(peer);
    if (!card || doc.entries[peer]?.hidden) return [];
    return [{ ...card, note: doc.entries[peer]?.note ?? card.note }];
  });
}
