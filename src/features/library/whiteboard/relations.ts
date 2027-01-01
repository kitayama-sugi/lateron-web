import type { StudyCard } from "./materials";
import { compositionForCard } from "./blocks";
import type { Placement } from "./document";

export type BoardLinkKind = "association" | "ai-reference";
export type MaterialPort = "in" | "out" | "ai-in" | "ai-out";
const ports = new Set<MaterialPort>(["in", "out", "ai-in", "ai-out"]);

export function itemHandleId(id: string, port: MaterialPort) {
  return JSON.stringify([id, port]);
}
export function materialEndpoint(nodeId: string, handleId: string | null | undefined) {
  if (!handleId) return undefined;
  if (ports.has(handleId as MaterialPort)) return { id: nodeId, port: handleId as MaterialPort };
  try {
    const parsed: unknown = JSON.parse(handleId);
    if (Array.isArray(parsed) && parsed.length === 2 && typeof parsed[0] === "string" &&
      typeof parsed[1] === "string" && ports.has(parsed[1] as MaterialPort))
      return { id: parsed[0], port: parsed[1] as MaterialPort };
  } catch { /* Only material handles created by this board can form links. */ }
  return undefined;
}
export function connectionKind(source: MaterialPort, target: MaterialPort): BoardLinkKind | undefined {
  if (source === "out" && target === "in") return "association";
  if (source === "ai-out" && target === "ai-in") return "ai-reference";
  return undefined;
}
export function isAiMaterial(card: StudyCard, placement: Placement = {}) {
  return card.kind !== "video" && compositionForCard(card, placement).blocks.some((block) => block.type === "ai");
}
