import type { BoardComposition } from "./blocks";
import type { CardSize, Placement, Point } from "./document";
import type { StudyCard } from "./materials";

export const timelineTrackKinds = ["frames", "subtitles", "words", "notes", "ai"] as const;
export type TimelineTrackKind = (typeof timelineTrackKinds)[number];
export type TimelineMode = "fragments" | "time";

export interface TimelineTrackState {
  position: Point;
  size: CardSize;
  collapsed: boolean;
  mode: TimelineMode;
  pixelsPerSecond: number;
}
export interface TimelineGroup {
  id: string;
  title: string;
  tracks: TimelineTrackKind[];
  position: Point;
  size: CardSize;
  mode: TimelineMode;
  pixelsPerSecond: number;
}
export interface TimelineState {
  enabled: boolean;
  groups: TimelineGroup[];
  tracks: Record<TimelineTrackKind, TimelineTrackState>;
  /** null keeps a material as an independent canvas card. */
  assignments: Record<string, TimelineTrackKind | null>;
  /** A user-selected time, not an assumed live playback position. */
  focusMs?: number;
}
export interface TimelineSegment {
  id: string;
  startMs?: number;
  endMs?: number;
  cueIds: string[];
}
export interface TimelineItem {
  id: string;
  card: StudyCard;
  placement: Placement;
  composition: BoardComposition;
  track: TimelineTrackKind;
  segmentId: string;
  startMs?: number;
  endMs?: number;
}
export interface TimelineModel {
  sourceUrl: string;
  durationMs: number;
  segments: TimelineSegment[];
  chapters: StudyCard[];
  items: Map<string, TimelineItem>;
  tracks: Record<TimelineTrackKind, TimelineItem[]>;
}
export interface TimelineModelInput {
  sourceUrl: string;
  cards: ReadonlyMap<string, StudyCard>;
  placements: Readonly<Record<string, Placement>>;
  subtitleIds: ReadonlySet<string>;
  state: TimelineState;
  durationMs?: number;
}
export interface TimelineColumn {
  segment: TimelineSegment;
  left: number;
  width: number;
}
export interface TimelineProjection {
  columns: TimelineColumn[];
  width: number;
  ticks: { timeMs: number; left: number }[];
}

/** Group/track ownership changes presentation, never the underlying material ID. */
export function timelineTrackNodeId(kind: TimelineTrackKind) {
  return `timeline-track:${kind}`;
}
export const TIMELINE_LABEL_WIDTH = 120;
export const TIMELINE_TRACK_CHROME = 80;
