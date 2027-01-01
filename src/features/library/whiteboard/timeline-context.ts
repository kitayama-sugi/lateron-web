import { createContext, type DragEvent } from "react";
import type { Node } from "@xyflow/react";
import type { CardSize, Link, Point } from "./document";
import type { StudyCard } from "./materials";
import {
  timelineTrackKinds,
  timelineTrackNodeId,
  type TimelineGroup,
  type TimelineMode,
  type TimelineModel,
  type TimelineState,
  type TimelineTrackKind,
} from "./timeline-types";

export type TimelineView = TimelineGroup & { detached?: TimelineTrackKind };
export type TimelineNodeData = {
  view: TimelineView;
  state: TimelineState;
  model: TimelineModel;
  links: Link[];
  selectedItemId: string | null;
};
export type TimelineCanvasNode = Node<TimelineNodeData, "timeline" | "timeline-track">;

export function timelineViews(state: TimelineState): TimelineView[] {
  const attached = new Set(state.groups.flatMap((group) => group.tracks));
  return [
    ...state.groups,
    ...timelineTrackKinds.filter((kind) => !attached.has(kind)).map((kind) => ({
      ...state.tracks[kind],
      id: timelineTrackNodeId(kind),
      title: "",
      tracks: [kind],
      detached: kind,
    })),
  ];
}

export const TimelineActions = createContext<{
  resize: (viewId: string, size: CardSize) => void;
  mode: (viewId: string, mode: TimelineMode) => void;
  scale: (viewId: string, pixelsPerSecond: number) => void;
  detach: (kind: TimelineTrackKind, position?: Point) => void;
  group: (kinds?: TimelineTrackKind[]) => void;
  reorder: (viewId: string, kind: TimelineTrackKind, offset: number) => void;
  collapse: (kind: TimelineTrackKind) => void;
  focus: (timeMs: number) => void;
  create: (kind: TimelineTrackKind, timeMs?: number) => void;
  reference: (itemId: string) => void;
  select: (itemId: string) => void;
  visibleItems: (viewId: string, ids: string[]) => void;
  sources: (itemId: string) => StudyCard[];
  choices: (itemId: string) => StudyCard[];
  drag: (event: DragEvent, kind: TimelineTrackKind) => void;
  dragEnd: () => void;
} | null>(null);
