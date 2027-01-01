import { expect, test } from "bun:test";
import {
  createComposition,
  decodeComposition,
  type BoardComposition,
} from "../src/features/library/whiteboard/blocks";
import {
  detachCardBlock,
  transferCardBlock,
} from "../src/features/library/whiteboard/composition-actions";
import {
  boardCards,
  decodeDocument,
  emptyDocument,
  patchCard,
} from "../src/features/library/whiteboard/document";
import type { StudyCard } from "../src/features/library/whiteboard/materials";

const source: StudyCard = { id: "note:source", kind: "note", text: "" };
const target: StudyCard = { id: "note:target", kind: "note", text: "" };
const url = "https://www.youtube.com/watch?v=jfKfPfyJRdk";
const composition: BoardComposition = {
  label: "Reading notes",
  layout: "media",
  tone: "warm",
  blocks: [
    {
      id: "image",
      type: "image",
      text: "Memory",
      url: "/preview/memory-brain.svg",
    },
    {
      id: "quote",
      type: "quote",
      text: "Learn by remembering.",
      style: "serif",
      emphasis: true,
    },
    {
      id: "origin",
      type: "source",
      text: "Original sentence",
      url,
      startMs: 8000,
    },
  ],
};
const document = () =>
  patchCard(
    patchCard(emptyDocument(), source.id, {
      material: source,
      composition,
      position: { x: 0, y: 0 },
      size: { width: 470, height: 280 },
    }),
    target.id,
    { material: target, composition: createComposition("blank", target.id) },
  );
const detach = (doc = document(), blockId = "quote") =>
  detachCardBlock(
    doc,
    source,
    blockId,
    "note:detached",
    { x: 500, y: 60 },
    { width: 360, height: 260 },
  );

test("detaching a fragment retains its style, source and time without changing the original material", () => {
  const doc = document();
  const before = JSON.stringify(doc);
  const next = detach(doc);
  expect(JSON.stringify(doc)).toBe(before);
  expect(
    next.entries[source.id]?.composition?.blocks.map((block) => block.id),
  ).toEqual(["image", "origin"]);
  expect(next.entries[source.id]?.size).toEqual(doc.entries[source.id]?.size);
  const detached = next.entries["note:detached"]!;
  expect(detached.composition?.tone).toBe("warm");
  expect(detached.composition?.layout).toBe("stack");
  expect(detached.composition?.blocks[0]).toMatchObject({
    type: "quote",
    text: "Learn by remembering.",
    style: "serif",
    emphasis: true,
  });
  expect(detached.composition?.blocks[1]).toMatchObject({
    type: "source",
    url,
    startMs: 8000,
  });
  expect(detached.material).toMatchObject({
    kind: "note",
    sourceUrl: url,
    startMs: 8000,
  });
  expect(
    boardCards([], decodeDocument(JSON.stringify(next))).has("note:detached"),
  ).toBe(true);
});

test("a detached block can move into another composition in one immutable change", () => {
  const doc = detach();
  const detached = doc.entries["note:detached"]!;
  const next = transferCardBlock(
    doc,
    detached.material!,
    target,
    detached.composition!.blocks[0]!.id,
  );
  expect(
    next.entries["note:detached"]?.composition?.blocks.map(
      (block) => block.type,
    ),
  ).toEqual(["source"]);
  expect(
    next.entries[target.id]?.composition?.blocks.map((block) => block.type),
  ).toEqual(["quote", "source"]);
  expect(next.entries[target.id]?.composition?.blocks[1]).toMatchObject({
    url,
    startMs: 8000,
  });
  expect(doc.entries[target.id]?.composition?.blocks).toHaveLength(0);
  expect(next.entries[target.id]?.composition?.tone).toBe("paper");
});

test("shared source references are not duplicated when several blocks move to the same card", () => {
  const first = transferCardBlock(document(), source, target, "image");
  const next = transferCardBlock(first, source, target, "quote");
  const blocks = next.entries[target.id]!.composition!.blocks;
  expect(blocks.map((block) => block.type)).toEqual([
    "image",
    "source",
    "quote",
  ]);
  expect(blocks[0]?.url).toBe("/preview/memory-brain.svg");
  expect(new Set(blocks.map((block) => block.id)).size).toBe(blocks.length);
  expect(next.entries[source.id]?.composition?.blocks).toHaveLength(1);
});

test("moving a source block itself does not copy unrelated source references", () => {
  const next = transferCardBlock(document(), source, target, "origin");
  expect(next.entries[target.id]?.composition?.blocks).toEqual([
    composition.blocks[2]!,
  ]);
  expect(next.entries[source.id]?.composition?.blocks).toHaveLength(2);
});

test("fragments from existing saved cards inherit the original source even without a source block", () => {
  const saved = { ...source, sourceUrl: url, startMs: 2500 };
  const doc = patchCard(document(), source.id, {
    composition: { ...composition, blocks: [composition.blocks[1]!] },
  });
  const next = transferCardBlock(doc, saved, target, "quote");
  expect(next.entries[target.id]?.composition?.blocks.at(-1)).toMatchObject({
    type: "source",
    url,
    startMs: 2500,
  });
});

test("videos, missing blocks, hidden targets and same-card moves cannot consume a block", () => {
  const doc = document();
  const video: StudyCard = { id: "video:player", kind: "video", text: "Video" };
  expect(transferCardBlock(doc, source, video, "quote")).toBe(doc);
  expect(transferCardBlock(doc, video, target, "quote")).toBe(doc);
  expect(transferCardBlock(doc, source, source, "quote")).toBe(doc);
  expect(transferCardBlock(doc, source, target, "missing")).toBe(doc);
  const hidden = patchCard(doc, target.id, { hidden: true });
  expect(transferCardBlock(hidden, source, target, "quote")).toBe(hidden);
  expect(
    detachCardBlock(
      doc,
      video,
      "quote",
      "note:new",
      { x: 0, y: 0 },
      { width: 360, height: 260 },
    ),
  ).toBe(doc);
  expect(detach(doc, "missing")).toBe(doc);
});

test("a full target rejects the whole move, including any source reference, without losing the original", () => {
  const doc = patchCard(document(), target.id, {
    composition: {
      ...createComposition("blank", target.id),
      blocks: Array.from({ length: 79 }, (_, i) => ({
        id: `text:${i}`,
        type: "text" as const,
        text: "Existing",
      })),
    },
  });
  expect(transferCardBlock(doc, source, target, "quote")).toBe(doc);
  expect(doc.entries[source.id]?.composition?.blocks).toHaveLength(3);
});

test("colliding block IDs are renewed and the resulting composition still decodes", () => {
  const doc = patchCard(document(), target.id, {
    composition: {
      ...createComposition("blank", target.id),
      blocks: [{ id: "quote", type: "text", text: "Already here" }],
    },
  });
  const next = transferCardBlock(doc, source, target, "quote");
  const blocks = next.entries[target.id]!.composition!.blocks;
  expect(new Set(blocks.map((block) => block.id)).size).toBe(3);
  expect(decodeComposition(next.entries[target.id]?.composition)).toBeDefined();
  expect(blocks.map((block) => block.text)).toContain("Already here");
});

test("saving a valid composition does not inject optional style or flag defaults", () => {
  const original = createComposition("quote", "example");
  const decoded = decodeComposition(JSON.parse(JSON.stringify(original)));
  expect(JSON.parse(JSON.stringify(decoded))).toEqual(
    JSON.parse(JSON.stringify(original)),
  );
});
