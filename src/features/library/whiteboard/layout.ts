import { Graph, layout } from "@dagrejs/dagre";
import type { StudyCard } from "./materials";
import type { Point } from "./document";

export const CARD_WIDTH = 264;
export const CHAPTER_WIDTH = 212;
export const VIDEO_OFFSET = CARD_WIDTH + 36;

export function initialLayout(cards: StudyCard[]) {
  const chapters = cards.filter((card) => card.kind === "chapter");
  const positions = new Map<string, Point>();
  const video = cards.find((card) => card.kind === "video");
  if (video) positions.set(video.id, { x: -VIDEO_OFFSET, y: 0 });
  if (!chapters.length) {
    // No synthetic title chapter: arrange materials alongside the video itself.
    if (video)
      cards
        .filter((card) => card !== video)
        .forEach((card, i) => {
          positions.set(card.id, {
            x: (i % 2) * (CARD_WIDTH + 34),
            y: Math.floor(i / 2) * 378,
          });
        });
    return positions;
  }
  const groups = chapters.map(() => [] as StudyCard[]);
  for (const card of cards) {
    if (card.kind === "chapter" || card.kind === "video") continue;
    const next = chapters.findIndex(
      (chapter) => (chapter.startMs ?? 0) > (card.startMs ?? 0),
    );
    const group = next < 0 ? chapters.length - 1 : Math.max(0, next - 1);
    groups[group]!.push(card);
  }
  // Reserve the vertical space occupied by each chapter's two columns of notes.
  const offsets = groups.map((group) => {
    const offsets: number[] = [];
    let height = 0;
    for (let i = 0; i < group.length; i += 2) {
      offsets.push(height);
      const pair = group.slice(i, i + 2);
      height += pair.some((card) => card.imageUrl) ? 378 : 264;
    }
    return { offsets, height: Math.max(108, height - 20) };
  });
  const graph = new Graph()
    .setGraph({ rankdir: "TB", ranksep: 52 })
    .setDefaultEdgeLabel(() => ({}));
  chapters.forEach((chapter, i) => {
    graph.setNode(chapter.id, {
      width: CHAPTER_WIDTH,
      height: offsets[i]!.height,
    });
    if (i) graph.setEdge(chapters[i - 1]!.id, chapter.id);
  });
  layout(graph);
  chapters.forEach((chapter, i) => {
    const y = graph.node(chapter.id).y - offsets[i]!.height / 2;
    positions.set(chapter.id, { x: 0, y });
    groups[i]!.forEach((card, j) =>
      positions.set(card.id, {
        x: CHAPTER_WIDTH + 58 + (j % 2) * (CARD_WIDTH + 34),
        y: y + offsets[i]!.offsets[Math.floor(j / 2)]!,
      }),
    );
  });
  return positions;
}
