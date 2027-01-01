import { expect, test } from "bun:test";
import {
  boardFrames,
  FRAME_SIZE,
  placeFrameGrid,
} from "../src/features/library/whiteboard/frames";
import { createComposition } from "../src/features/library/whiteboard/blocks";
import {
  emptyDocument,
  patchCard,
} from "../src/features/library/whiteboard/document";
import type { StudyCard } from "../src/features/library/whiteboard/materials";

const sourceUrl = "https://www.youtube.com/watch?v=jfKfPfyJRdk";
const frame = (id: string, startMs = 1000): StudyCard => ({
  id,
  kind: "frame",
  text: "A useful moment",
  imageUrl: "/preview/memory-frame-0.jpg",
  startMs,
  sourceUrl,
});

test("the frame gallery sorts explicit frames and does not invent screenshots from covers or illustrations", () => {
  const frames = boardFrames(
    [
      frame("frame:later", 4000),
      { ...frame("video:cover"), kind: "video" },
      { ...frame("note:diagram"), kind: "note" },
      { ...frame("frame:subtitle"), imageUrl: undefined },
      { ...frame("frame:unknown"), startMs: undefined },
      { ...frame("frame:unsafe"), imageUrl: "javascript:alert(1)" },
      { ...frame("frame:other"), sourceUrl: "https://example.com/other" },
      frame("frame:first", 0),
    ],
    [],
    emptyDocument(),
    sourceUrl,
  );
  expect(frames.map((card) => card.id)).toEqual(["frame:first", "frame:later"]);
});

test("manual frame compositions use the current image and timestamp, not stale material values", () => {
  const card = frame("frame:manual", 1000);
  const composition = createComposition("frame", card.id);
  composition.blocks[0]!.url = "/preview/memory-frame-8.jpg";
  const source = composition.blocks.find((block) => block.type === "source")!;
  source.url = sourceUrl;
  source.startMs = 8000;
  const doc = patchCard(emptyDocument(), card.id, {
    material: card,
    composition,
  });
  const frames = boardFrames([card], [card], doc, sourceUrl);
  expect(frames).toHaveLength(1);
  expect(frames[0]).toMatchObject({
    startMs: 8000,
    imageUrl: "/preview/memory-frame-8.jpg",
  });
  const noImage = patchCard(doc, card.id, {
    composition: {
      ...composition,
      blocks: composition.blocks.filter((block) => block.type !== "image"),
    },
  });
  expect(boardFrames([card], [card], noImage, sourceUrl)).toHaveLength(0);
  const missingTime = patchCard(doc, card.id, {
    composition: {
      ...composition,
      blocks: composition.blocks.map((block) =>
        block.type === "source" ? { ...block, startMs: undefined } : block,
      ),
    },
  });
  expect(boardFrames([card], [card], missingTime, sourceUrl)).toHaveLength(0);
});

test("adding frames creates an ordered grid without changing existing cards", () => {
  const original = patchCard(emptyDocument(), "note:reading", {
    position: { x: 10, y: 20 },
    note: "Keep this",
  });
  const frames = Array.from({ length: 5 }, (_, i) =>
    frame(`frame:${i}`, i * 1000),
  );
  const result = placeFrameGrid(original, frames, new Set(), {
    x: 100,
    y: 500,
  });
  expect(result.added).toHaveLength(5);
  expect(result.doc.entries["note:reading"]).toBe(
    original.entries["note:reading"],
  );
  expect(result.doc.entries["frame:0"]?.position).toEqual({ x: 100, y: 500 });
  expect(result.doc.entries["frame:1"]?.position?.x).toBeGreaterThan(100);
  expect(result.doc.entries["frame:4"]?.position).toEqual({ x: 100, y: 948 });
  expect(result.doc.entries["frame:0"]?.size).toEqual(FRAME_SIZE);
  expect(Object.keys(original.entries)).toEqual(["note:reading"]);
  expect(
    placeFrameGrid(result.doc, frames, new Set(), { x: 999, y: 999 }).doc,
  ).toBe(result.doc);
});

test("restoring a frame keeps its edited composition and dimensions; collection frames are not duplicated", () => {
  const card = frame("frame:restore");
  const composition = createComposition("frame", card.id);
  const original = patchCard(emptyDocument(), card.id, {
    material: card,
    hidden: true,
    position: { x: 12, y: 34 },
    size: { width: 430, height: 500 },
    composition,
  });
  const already = frame("frame:collection", 5000);
  const result = placeFrameGrid(
    original,
    [card, already],
    new Set([already.id]),
    { x: 900, y: 900 },
  );
  expect(result.added.map((item) => item.id)).toEqual([card.id]);
  expect(result.doc.entries[card.id]).toMatchObject({
    hidden: false,
    position: { x: 12, y: 34 },
    size: { width: 430, height: 500 },
  });
  expect(result.doc.entries[card.id]?.composition).toBe(composition);
  expect(result.doc.entries[already.id]).toBeUndefined();
});
