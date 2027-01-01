import {
  blockLabel,
  compositionForCard,
  removeBlock,
  type BoardBlock,
  type BoardComposition,
} from "./blocks";
import {
  patchCard,
  type BoardDocument,
  type CardSize,
  type Point,
} from "./document";
import { frameUrl, type StudyCard } from "./materials";

/** A moved fragment keeps the source references from its original composition. */
function withSources(
  card: StudyCard,
  composition: BoardComposition,
  block: BoardBlock,
): BoardBlock[] {
  if (block.type === "source") return [block];
  const sources = composition.blocks.filter(
    (item) =>
      item.type === "source" && (item.url || item.startMs !== undefined),
  );
  const url = frameUrl(card.sourceUrl);
  if (url && !sources.some((item) => item.url === url)) {
    sources.push({
      id: `${block.id}:source`,
      type: "source",
      text: "",
      url,
      startMs: card.startMs,
    });
  }
  return [block, ...sources];
}

function appendUniqueBlocks(existing: BoardBlock[], incoming: BoardBlock[]) {
  const blocks = [...existing];
  const ids = new Set(blocks.map((block) => block.id));
  for (const block of incoming) {
    if (
      block.type === "source" &&
      blocks.some(
        (item) =>
          item.type === "source" &&
          item.url === block.url &&
          item.startMs === block.startMs &&
          item.text === block.text,
      )
    )
      continue;
    let id = block.id;
    let suffix = 1;
    while (ids.has(id)) id = `${block.id}:${suffix++}`;
    ids.add(id);
    blocks.push({ ...block, id });
  }
  return blocks;
}

export function detachCardBlock(
  doc: BoardDocument,
  source: StudyCard,
  blockId: string,
  id: string,
  position: Point,
  size: CardSize,
): BoardDocument {
  if (
    source.kind === "video" ||
    id === source.id ||
    doc.entries[source.id]?.hidden ||
    doc.entries[id]
  )
    return doc;
  const composition = compositionForCard(source, doc.entries[source.id] ?? {});
  const block = composition.blocks.find((item) => item.id === blockId);
  if (!block) return doc;
  const blocks = withSources(source, composition, block).map((item, index) => ({
    ...item,
    id: `${id}:block:${index}`,
  }));
  if (blocks.length > 80) return doc;
  const origin = blocks.find((item) => item.type === "source" && item.url);
  const next = patchCard(doc, source.id, {
    composition: removeBlock(composition, blockId),
  });
  return patchCard(next, id, {
    material: {
      id,
      kind: "note",
      text: "",
      sourceUrl: origin?.url,
      startMs: origin?.startMs,
    },
    composition: {
      label: blockLabel(block.type),
      layout: "stack",
      tone: composition.tone,
      blocks,
    },
    position,
    size,
  });
}

/** Both compositions change in one document write, never by deleting source data. */
export function transferCardBlock(
  doc: BoardDocument,
  source: StudyCard,
  target: StudyCard,
  blockId: string,
): BoardDocument {
  if (
    source.id === target.id ||
    source.kind === "video" ||
    target.kind === "video" ||
    doc.entries[source.id]?.hidden ||
    doc.entries[target.id]?.hidden
  )
    return doc;
  const from = compositionForCard(source, doc.entries[source.id] ?? {});
  const to = compositionForCard(target, doc.entries[target.id] ?? {});
  const block = from.blocks.find((item) => item.id === blockId);
  if (!block) return doc;
  const blocks = appendUniqueBlocks(
    to.blocks,
    withSources(source, from, block),
  );
  if (blocks.length > 80) return doc;
  return patchCard(
    patchCard(doc, source.id, { composition: removeBlock(from, blockId) }),
    target.id,
    { composition: { ...to, blocks } },
  );
}
