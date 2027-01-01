import type { StudyNode } from "./context";
import type { TimelineCanvasNode } from "./timeline-context";
export type CanvasNode = StudyNode | TimelineCanvasNode;
export function isTimelineNode(node: CanvasNode): node is TimelineCanvasNode {
  return node.type === "timeline" || node.type === "timeline-track";
}
export function isStudyNode(node: CanvasNode): node is StudyNode {
  return !isTimelineNode(node);
}
