import { useMemo, useRef, type Dispatch, type SetStateAction } from "react";
import type { Edge, ReactFlowInstance } from "@xyflow/react";
import * as m from "../../../paraglide/messages.js";
import { createAiId } from "../ai/history";
import { createBlock, createComposition, type TemplateId } from "./blocks";
import { connectCards, patchCard, type BoardDocument, type Point } from "./document";
import type { CanvasNode } from "./canvas-types";
import type { StudyCard } from "./materials";
import { assignTimelineItem, combineTimelineTracks, createTimelineState, detachTimelineTrack, joinTimelineTrack, patchTimelineView, reorderTimelineTrack, setTimelineTrackCollapsed } from "./timeline-model";
import { timelineTrackKinds, type TimelineModel, type TimelineState, type TimelineTrackKind } from "./timeline-types";
import type { TimelineActions } from "./timeline-context";
import type { ContextType } from "react";

type Actions = NonNullable<ContextType<typeof TimelineActions>>;
interface Options {
  timeline: TimelineState;
  model: TimelineModel;
  sourceUrl: string;
  update: (change: (doc: BoardDocument) => BoardDocument) => void;
  flow: ReactFlowInstance<CanvasNode, Edge>;
  vacant: (width?: number, height?: number) => Point;
  select: (id: string | null) => void;
  compose: (id: string) => void;
  openManager: (kinds: TimelineTrackKind[]) => void;
  closePanels: () => void;
  notify: (message: string) => void;
  mounted: Dispatch<SetStateAction<Record<string, string[]>>>;
  dragging: { current: TimelineTrackKind | null };
  sources: Actions["sources"];
  choices: Actions["choices"];
}
export const timelineDragType = "application/x-lateron-timeline-track";

export function useTimelineWorkspace(options: Options) {
  const current = useRef(options);
  current.current = options;
  return useMemo(() => {
    const change = (fn: (state: TimelineState) => TimelineState) =>
      current.current.update((doc) => {
        const state = doc.timeline ?? createTimelineState();
        const next = fn(state);
        return next === state && doc.timeline ? doc : { ...doc, timeline: next };
      });
    const show = (position: Point, width: number, height: number) => {
      void current.current.flow.fitBounds({ ...position, width, height }, { padding: 0.15, duration: 180 });
    };
    const detach: Actions["detach"] = (kind, position) => {
      let next = current.current.timeline;
      change((state) => (next = detachTimelineTrack(state, kind, position)));
      current.current.closePanels();
      const track = next.tracks[kind];
      if (!position) show(track.position, track.size.width, track.size.height);
      current.current.notify(m.tl_detached_notice());
    };
    const create = (kind: TimelineTrackKind, timeMs?: number, referenceId?: string) => {
      if (kind === "subtitles") return;
      const id = `note:${createAiId("timeline")}`;
      const template: TemplateId = kind === "frames" ? "frame" : kind === "words" ? "vocabulary" : kind === "ai" ? "ai" : "note";
      const composition = createComposition(template, id);
      const time = Number.isSafeInteger(timeMs) && timeMs! >= 0 ? timeMs : undefined;
      const sourceUrl = current.current.sourceUrl;
      composition.blocks = composition.blocks.map((block) => ({
        ...block,
        ...(block.type === "vocabulary" || block.type === "tags" ? { text: "" } : {}),
        ...(block.type === "source" ? { text: "", url: sourceUrl, startMs: time } : {}),
      }));
      if (!composition.blocks.some((block) => block.type === "source"))
        composition.blocks.push({ ...createBlock("source", `${id}:source`), text: "", url: sourceUrl, startMs: time });
      const material: StudyCard = { id, kind: kind === "frames" ? "frame" : "note", text: "", sourceUrl, startMs: time };
      current.current.update((doc) => {
        const state = assignTimelineItem(doc.timeline ?? createTimelineState(), id, kind);
        let next = patchCard({ ...doc, timeline: { ...state, enabled: true, focusMs: time ?? state.focusMs } }, id, { material, composition });
        if (referenceId) next = connectCards(next, referenceId, id, "ai-reference");
        return next;
      });
      current.current.select(id);
      if (kind === "frames" || kind === "words") current.current.compose(id);
    };
    const actions: Actions = {
      resize: (id, size) => change((state) => patchTimelineView(state, id, { size })),
      mode: (id, mode) => change((state) => patchTimelineView(state, id, { mode })),
      scale: (id, pixelsPerSecond) => change((state) => patchTimelineView(state, id, { pixelsPerSecond })),
      detach,
      group: (kinds) => current.current.openManager(kinds ?? [...timelineTrackKinds]),
      reorder: (id, kind, offset) => change((state) => reorderTimelineTrack(state, id, kind, offset)),
      collapse: (kind) => change((state) => setTimelineTrackCollapsed(state, kind, !state.tracks[kind].collapsed)),
      focus: (focusMs) => {
        if (Number.isSafeInteger(focusMs) && focusMs >= 0)
          change((state) => state.focusMs === focusMs ? state : { ...state, focusMs });
      },
      create,
      reference: (id) => {
        const item = current.current.model.items.get(id);
        if (item) create("ai", item.startMs, id);
      },
      select: (id) => current.current.select(id),
      visibleItems: (id, ids) => current.current.mounted((previous) => {
        const before = previous[id] ?? [];
        if (before.length === ids.length && before.every((item, i) => item === ids[i])) return previous;
        if (!ids.length) { const next = { ...previous }; delete next[id]; return next; }
        return { ...previous, [id]: ids };
      }),
      sources: (id) => current.current.sources(id),
      choices: (id) => current.current.choices(id),
      drag: (event, kind) => {
        current.current.dragging.current = kind;
        event.dataTransfer.setData(timelineDragType, kind);
        event.dataTransfer.effectAllowed = "move";
      },
      dragEnd: () => { current.current.dragging.current = null; },
    };
    return {
      actions,
      detach,
      join: (kind: TimelineTrackKind, id: string) => {
        change((state) => joinTimelineTrack(state, kind, id));
        current.current.notify(m.tl_grouped_notice());
      },
      combine: (kinds: TimelineTrackKind[], title: string) => {
        const id = `timeline-group:${createAiId("group")}`;
        const position = current.current.vacant(900, 824);
        let next = current.current.timeline;
        change((state) => (next = combineTimelineTracks(state, kinds, id, title.trim().slice(0, 80), position)));
        const group = next.groups.find((view) => view.id === id);
        if (!group) return;
        current.current.closePanels();
        show(group.position, group.size.width, group.size.height);
        current.current.notify(m.tl_grouped_notice());
      },
      setEnabled: (enabled: boolean) => {
        const position = current.current.vacant(900, 824);
        let state = current.current.timeline;
        current.current.update((doc) => {
          state = doc.timeline ?? createTimelineState(position);
          return { ...doc, timeline: { ...state, enabled } };
        });
        current.current.closePanels();
        current.current.select(null);
        if (enabled) {
          const view = state.groups[0] ?? state.tracks.frames;
          show(view.position, view.size.width, view.size.height);
        } else {
          requestAnimationFrame(() => void current.current.flow.fitView({ maxZoom: 1, padding: 0.15, duration: 180 }));
        }
      },
      assign: (id: string, kind: TimelineTrackKind | null) => {
        const freePosition = kind === null ? current.current.vacant() : undefined;
        current.current.update((doc) => {
          const state = assignTimelineItem(doc.timeline ?? createTimelineState(), id, kind);
          const item = current.current.model.items.get(id);
          let next: BoardDocument = { ...doc, timeline: state };
          if (freePosition && item) next = patchCard(next, id, { material: item.card, position: doc.entries[id]?.position ?? freePosition });
          return next;
        });
        if (freePosition) show(freePosition, 360, 260);
      },
    };
  }, []);
}
