import {
  cardWithComposition,
  decodeComposition,
  type BoardComposition,
} from "./blocks";
import type { StudyCard } from "./materials";
import { frameUrl } from "./materials";
import { createTimelineState, decodeTimelineState } from "./timeline-model";
import type { TimelineState } from "./timeline-types";
import type { BoardLinkKind } from "./relations";

export interface Point {
  x: number;
  y: number;
}
export interface Link {
  source: string;
  target: string;
  kind?: BoardLinkKind;
}
export interface CardSize {
  width: number;
  height: number;
}
export interface Placement {
  position?: Point;
  size?: CardSize;
  composition?: BoardComposition;
  hidden?: boolean;
  note?: string;
  ai?: boolean;
  answer?: string;
  example?: boolean;
  // Local cards keep their material here. Synced cards use the article snapshot.
  material?: StudyCard;
}
export interface BoardDocument {
  entries: Record<string, Placement>;
  links: Link[];
  viewport?: Point & { zoom: number };
  timeline?: TimelineState;
}

export function emptyDocument(): BoardDocument {
  return { entries: {}, links: [] };
}

export function boardStorageKey(
  entryId: string,
  preview: boolean,
  owner: string | null,
  hasSession: boolean,
): string | null {
  const scope = preview ? "preview" : owner ? `user:${owner}`
    : !hasSession && import.meta.env.DEV ? "dev-preview" : null;
  return scope && `lateron.whiteboard.v1:${JSON.stringify([scope, entryId])}`;
}

export function initialBoardDocument(cards: StudyCard[], preview: boolean): BoardDocument {
  const video = !preview && cards.find((card) => card.kind === "video");
  if (!video) return emptyDocument();
  return {
    entries: {
      [video.id]: { position: { x: 0, y: 24 }, size: { width: 420, height: 236 } },
    },
    links: [],
    timeline: createTimelineState(),
  };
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
    (raw.kind !== "note" && raw.kind !== "frame" && raw.kind !== "word")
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
    endMs:
      typeof raw.endMs === "number" && Number.isSafeInteger(raw.endMs) &&
      raw.endMs > (typeof raw.startMs === "number" ? raw.startMs : 0)
        ? raw.endMs : undefined,
    trackId: typeof raw.trackId === "string" ? raw.trackId : undefined,
    language: typeof raw.language === "string" ? raw.language : undefined,
    meaning: typeof raw.meaning === "string" ? raw.meaning : undefined,
    sentence: typeof raw.sentence === "string" ? raw.sentence : undefined,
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
        size:
          object(row.size) &&
          typeof row.size.width === "number" &&
          typeof row.size.height === "number" &&
          Number.isFinite(row.size.width) &&
          Number.isFinite(row.size.height) &&
          row.size.width >= 160 &&
          row.size.width <= 2400 &&
          row.size.height >= 80 &&
          row.size.height <= 2400
            ? { width: row.size.width, height: row.size.height }
            : undefined,
        composition: decodeComposition(row.composition),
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
        link.source !== link.target &&
        (link.kind === undefined || link.kind === "association" || link.kind === "ai-reference"),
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
    const timeline = decodeTimelineState(value.timeline);
    if (timeline) result.timeline = timeline;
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
  return JSON.stringify(link.kind === "ai-reference"
    ? [link.source, link.target, "ai-reference"]
    : [link.source, link.target]);
}

export function connectCards(
  doc: BoardDocument,
  source: string,
  target: string,
  kind: BoardLinkKind = "association",
): BoardDocument {
  if (
    source === target ||
    doc.links.some((link) => link.source === source && link.target === target &&
      (link.kind ?? "association") === kind)
  )
    return doc;
  const link: Link = kind === "ai-reference" ? { source, target, kind } : { source, target };
  return { ...doc, links: [...doc.links, link] };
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
  for (const { source, target, kind } of doc.links) {
    if (kind === "ai-reference" && target === id) peers.add(source);
  }
  return [...peers].flatMap((peer) => {
    const card = cards.get(peer);
    if (!card || doc.entries[peer]?.hidden) return [];
    return [
      cardWithComposition(
        { ...card, note: doc.entries[peer]?.note ?? card.note },
        doc.entries[peer]?.composition,
      ),
    ];
  });
}
