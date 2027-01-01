import type { Edge } from "@xyflow/react";
import type { BoardDocument, Link } from "./document";
import { linkId } from "./document";
import type { CanvasNode } from "./canvas-types";
import { isTimelineNode } from "./canvas-types";
import { itemHandleId, isAiMaterial, type MaterialPort } from "./relations";
import { timelineOwner } from "./timeline-model";
import type { TimelineCanvasNode, TimelineView } from "./timeline-context";
import type { TimelineModel, TimelineState } from "./timeline-types";

export function materialCanvasOwner(id: string, model: TimelineModel, state: TimelineState, enabled: boolean) {
  const item = enabled && model.items.get(id);
  return item ? timelineOwner(state, item.track) : id;
}

export function timelineFlowNodes(
  views: TimelineView[], state: TimelineState, model: TimelineModel,
  links: Link[], selectedItemId: string | null, previous: Map<string, CanvasNode>,
): TimelineCanvasNode[] {
  return views.map((view) => {
    const candidate = previous.get(view.id);
    const old = candidate && isTimelineNode(candidate) ? candidate : undefined;
    const width = old?.resizing ? old.width ?? view.size.width : view.size.width;
    const height = old?.resizing ? old.height ?? view.size.height : view.size.height;
    return {
      ...old,
      id: view.id,
      type: view.detached ? "timeline-track" : "timeline",
      dragHandle: ".wb-timeline-head",
      position: old?.dragging || old?.resizing ? old.position : view.position,
      width, height, style: { width, height },
      selected: old?.selected ?? false,
      data: { view, state, model, links, selectedItemId },
    };
  });
}
/** Edges target material handles, not a permanent parent container. */
export function materialEdges(
  doc: Pick<BoardDocument, "links" | "entries">,
  model: TimelineModel,
  state: TimelineState,
  enabled: boolean,
  standalone: Set<string>,
  mounted: Record<string, string[]>,
  selected: Set<string>,
  cards: ReadonlyMap<string, import("./materials").StudyCard>,
): Edge[] {
  const endpoint = (id: string, port: MaterialPort) => {
    const item = enabled && model.items.get(id);
    if (!item) return standalone.has(id) ? { node: id, handle: port } : undefined;
    const node = timelineOwner(state, item.track);
    return mounted[node]?.includes(id) ? { node, handle: itemHandleId(id, port) } : undefined;
  };
  return doc.links.flatMap((link) => {
    const ai = link.kind === "ai-reference";
    const targetCard = cards.get(link.target);
    if (ai && (!targetCard || !isAiMaterial(targetCard, doc.entries[link.target]))) return [];
    const source = endpoint(link.source, ai ? "ai-out" : "out");
    const target = endpoint(link.target, ai ? "ai-in" : "in");
    if (!source || !target) return [];
    return [{
      id: linkId(link),
      source: source.node, target: target.node,
      sourceHandle: source.handle, targetHandle: target.handle,
      type: "default",
      selected: selected.has(linkId(link)),
      className: ai ? "wb-reference-edge" : "wb-association-edge",
      data: { materialSource: link.source, materialTarget: link.target, kind: ai ? "ai-reference" : "association" },
      style: ai ? { stroke: "#6f98b1", strokeWidth: 1.5, strokeDasharray: "5 4" } : undefined,
    } satisfies Edge];
  });
}
