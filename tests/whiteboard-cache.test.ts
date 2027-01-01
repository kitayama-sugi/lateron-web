import { expect, test } from "bun:test";
import { readBoardSnapshot } from "../src/features/library/whiteboard/useBoardDocument";
import {
  emptyDocument,
  patchCard,
} from "../src/features/library/whiteboard/document";

const initial = patchCard(emptyDocument(), "note:one", {
  material: { id: "note:one", kind: "note", text: "" },
  note: "Keep reading",
  position: { x: 10, y: 20 },
});

test("reading back an own write keeps document, entries, links and card references", () => {
  const current = { doc: initial, serialized: JSON.stringify(initial) };
  expect(readBoardSnapshot(current, current.serialized)).toBe(current);
  const doc = { ...initial, viewport: { x: 50, y: 60, zoom: 0.75 } };
  const saved = { doc, serialized: JSON.stringify(doc) };
  const next = readBoardSnapshot(saved, saved.serialized);
  expect(next.doc.entries).toBe(initial.entries);
  expect(next.doc.entries["note:one"]).toBe(initial.entries["note:one"]);
  expect(next.doc.links).toBe(initial.links);
});

test("a newer tab's content is decoded rather than overwritten by the cached snapshot", () => {
  const current = { doc: initial, serialized: JSON.stringify(initial) };
  const external = patchCard(initial, "note:one", { note: "Edited elsewhere" });
  const next = readBoardSnapshot(current, JSON.stringify(external));
  expect(next).not.toBe(current);
  expect(next.doc.entries["note:one"]?.note).toBe("Edited elsewhere");
  expect(current.doc.entries["note:one"]?.note).toBe("Keep reading");
  expect(readBoardSnapshot(next, next.serialized)).toBe(next);
});

test("storage clearing restores the seed while malformed external values are safely decoded", () => {
  const current = { doc: initial, serialized: JSON.stringify(initial) };
  const reset = readBoardSnapshot(current, null, initial);
  expect(reset.doc).toBe(initial);
  expect(reset.serialized).toBeNull();
  expect(readBoardSnapshot(reset, null, initial)).toBe(reset);
  expect(readBoardSnapshot(current, "not json").doc).toEqual(emptyDocument());
});
