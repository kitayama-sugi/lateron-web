import { expect, test } from "bun:test";
import {
  blockTypes,
  cardWithComposition,
  compositionForCard,
  compositionText,
  createBlock,
  createComposition,
  decodeComposition,
  removeBlock,
  reorderBlocks,
  templateIds,
  updateBlock,
} from "../src/features/library/whiteboard/blocks";
import {
  boardCards,
  connectCards,
  decodeDocument,
  emptyDocument,
  hideCards,
  linkedCards,
  patchCard,
  placeCard,
} from "../src/features/library/whiteboard/document";
import {
  createMemoryArticle,
  memoryBoardDocument,
  memoryMaterials,
} from "../src/features/library/preview/memory";
import type { StudyCard } from "../src/features/library/whiteboard/materials";

const card: StudyCard = { id: "note:custom", kind: "note", text: "" };
const url = "http://localhost:3001/zh/preview?example=memory";

test("every preset is a composition of reusable blocks, not a video wrapper", () => {
  for (const template of templateIds) {
    const composition = createComposition(template, template);
    expect(new Set(composition.blocks.map((block) => block.id)).size).toBe(
      composition.blocks.length,
    );
    expect(
      composition.blocks.every((block) => blockTypes.includes(block.type)),
    ).toBe(true);
    expect(
      decodeComposition(JSON.parse(JSON.stringify(composition))),
    ).toMatchObject({
      label: composition.label,
      layout: composition.layout,
      tone: composition.tone,
    });
  }
  expect(blockTypes).not.toContain("video");
  expect(createComposition("blank", "empty").blocks).toEqual([]);
});

test("blocks can be added, updated, reordered and removed without mutating the preset", () => {
  const original = createComposition("quote", card.id);
  const added = {
    ...original,
    blocks: [...original.blocks, createBlock("image", "extra:image")],
  };
  const block = { ...added.blocks[0]!, text: "My own quote" };
  const changed = updateBlock(added, block);
  expect(original.blocks[0]?.text).not.toBe("My own quote");
  expect(changed.blocks[0]).toEqual(block);
  const reordered = reorderBlocks(changed, "extra:image", block.id);
  expect(reordered.blocks[0]?.type).toBe("image");
  expect(changed.blocks.at(-1)?.id).toBe("extra:image");
  expect(removeBlock(reordered, "extra:image").blocks).toHaveLength(
    original.blocks.length,
  );
  expect(reorderBlocks(original, "missing", block.id)).toBe(original);
});

test("card sizes, compositions and moved top/left positions survive storage and restore", () => {
  const composition = createComposition("vocabulary", card.id);
  let doc = placeCard(emptyDocument(), card, { x: 90, y: 140 }, false);
  doc = patchCard(doc, card.id, {
    composition,
    position: { x: 45, y: 85 },
    size: { width: 430, height: 370 },
  });
  doc = hideCards(doc, [card.id]);
  const restored = decodeDocument(JSON.stringify(doc));
  expect(restored.entries[card.id]).toMatchObject({
    position: { x: 45, y: 85 },
    size: { width: 430, height: 370 },
    hidden: true,
    material: card,
    composition: { layout: composition.layout },
  });
  expect(
    restored.entries[card.id]?.composition?.blocks.map((block) => block.type),
  ).toEqual(composition.blocks.map((block) => block.type));
  const visible = placeCard(
    restored,
    card,
    restored.entries[card.id]!.position!,
    false,
  );
  expect(visible.entries[card.id]?.hidden).toBe(false);
  expect(visible.entries[card.id]?.size).toEqual({ width: 430, height: 370 });
  expect(visible.entries[card.id]?.composition).toEqual(
    restored.entries[card.id]?.composition,
  );
});

test("invalid sizes and malformed or unsafe blocks are rejected without losing valid geometry", () => {
  const valid = createComposition("note", card.id);
  const raw = {
    entries: {
      [card.id]: {
        position: { x: 1, y: 2 },
        size: { width: -1, height: 1 },
        composition: valid,
      },
    },
    links: [],
  };
  expect(
    decodeDocument(JSON.stringify(raw)).entries[card.id]?.size,
  ).toBeUndefined();
  raw.entries[card.id]!.size = { width: 2500, height: 300 };
  expect(
    decodeDocument(JSON.stringify(raw)).entries[card.id]?.size,
  ).toBeUndefined();
  raw.entries[card.id]!.size = { width: 300, height: 300 };
  expect(
    decodeDocument(JSON.stringify(raw)).entries[card.id]?.position,
  ).toEqual({ x: 1, y: 2 });
  expect(
    decodeComposition({ ...valid, blocks: [valid.blocks[0], valid.blocks[0]] }),
  ).toBeUndefined();
  expect(
    decodeComposition({
      ...valid,
      blocks: [{ id: "video", type: "video", text: "" }],
    }),
  ).toBeUndefined();
  const decoded = decodeComposition({
    ...valid,
    blocks: [
      { id: "image", type: "image", text: "", url: "javascript:alert(1)" },
      { id: "source", type: "source", text: "", startMs: -1, url },
    ],
  });
  expect(decoded?.blocks[0]?.url).toBeUndefined();
  expect(decoded?.blocks[1]?.startMs).toBeUndefined();
  expect(decoded?.blocks[1]?.url).toBe(url);
});

test("existing vocabulary, notes and legacy AI cards render through the same block model", () => {
  const word: StudyCard = {
    id: "word:retrieval",
    kind: "word",
    text: "retrieval",
    meaning: "回忆",
    sentence: "Practice retrieval.",
    translation: "练习回忆。",
    sourceUrl: url,
    startMs: 8000,
  };
  const composition = compositionForCard(word, {});
  expect(composition.blocks.map((block) => block.type)).toEqual([
    "vocabulary",
    "translation",
    "text",
    "translation",
    "source",
  ]);
  expect(composition.blocks.at(-1)).toMatchObject({ startMs: 8000, url });
  expect(word.text).toBe("retrieval");
  const legacyAi = compositionForCard(card, {
    ai: true,
    note: "Why?",
    answer: "Because.",
    example: true,
  });
  expect(legacyAi.blocks).toMatchObject([
    { type: "ai", text: "Why?", detail: "Because.", example: true },
  ]);
});

test("AI links use the current composition text and image rather than stale source fields", () => {
  const source: StudyCard = {
    id: "word:source",
    kind: "word",
    text: "Old term",
    meaning: "Old meaning",
    sentence: "Old sentence",
    imageUrl: "/old.jpg",
  };
  const composition = {
    ...createComposition("blank", source.id),
    blocks: [
      { id: "heading", type: "heading" as const, text: "Updated memory" },
      { id: "note", type: "note" as const, text: "Use active recall." },
      {
        id: "image",
        type: "image" as const,
        text: "",
        url: "/preview/memory-brain.svg",
      },
    ],
  };
  const target = { ...card, id: "note:ai" };
  const doc = connectCards(
    patchCard(emptyDocument(), source.id, { composition }),
    source.id,
    target.id,
    "ai-reference",
  );
  const linked = linkedCards(target.id, boardCards([source, target], doc), doc);
  expect(linked[0]?.text).toBe("Updated memory\nUse active recall.");
  expect(linked[0]?.meaning).toBeUndefined();
  expect(linked[0]?.sentence).toBeUndefined();
  expect(linked[0]?.imageUrl).toBe("/preview/memory-brain.svg");
  expect(compositionText(composition)).toBe(
    cardWithComposition(source, composition).text,
  );
  expect(source.text).toBe("Old term");
});

test("the guest memory board restores as ordinary compositions plus one independent player", () => {
  const article = createMemoryArticle(url);
  const materials = memoryMaterials(article);
  const doc = decodeDocument(JSON.stringify(memoryBoardDocument(article)));
  const cards = boardCards(materials.initial, doc);
  expect(
    [...cards.values()].filter((item) => item.kind === "video"),
  ).toHaveLength(1);
  expect(doc.entries[`video:${article.entry.id}`]?.composition).toBeUndefined();
  expect(doc.entries[`video:${article.entry.id}`]?.size).toEqual({
    width: 720,
    height: 405,
  });
  expect(
    [...cards.values()].filter((item) => item.kind === "note"),
  ).toHaveLength(8);
  expect(doc.links).toHaveLength(3);
  expect(materials.baseCues.map((cue) => cue.startMs)).toEqual([0, 4000, 8000]);
});
