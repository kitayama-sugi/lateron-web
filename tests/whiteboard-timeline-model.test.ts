import { expect, test } from "bun:test";
import { compositionForCard, type BoardBlock, type BoardComposition } from "../src/features/library/whiteboard/blocks";
import type { Placement } from "../src/features/library/whiteboard/document";
import type { StudyCard } from "../src/features/library/whiteboard/materials";
import {
  assignTimelineItem,
  buildTimelineModel,
  combineTimelineTracks,
  createTimelineState,
  decodeTimelineState,
  detachTimelineTrack,
  joinTimelineTrack,
  patchTimelineView,
  reorderTimelineTrack,
  setTimelineTrackCollapsed,
  timelineOwner,
  timelineProjection,
  visibleTimelineColumns,
} from "../src/features/library/whiteboard/timeline-model";
import {
  TIMELINE_TRACK_CHROME,
  timelineTrackKinds,
  timelineTrackNodeId,
  type TimelineModel,
  type TimelineModelInput,
  type TimelineState,
  type TimelineTrackKind,
} from "../src/features/library/whiteboard/timeline-types";

const sourceUrl = "https://example.com/video/one";
const otherUrl = "https://example.com/video/two";
const main = "timeline-group:main";

function card(id: string, kind: StudyCard["kind"] = "note", patch: Partial<StudyCard> = {}): StudyCard {
  return { id, kind, text: `Original ${id}`, sourceUrl, ...patch };
}

function composition(blocks: BoardBlock[]): BoardComposition {
  return { label: "Edited locally", layout: "stack", tone: "paper", blocks };
}

function model(cards: StudyCard[], patch: Partial<Omit<TimelineModelInput, "cards">> = {}): TimelineModel {
  return buildTimelineModel({
    sourceUrl,
    cards: new Map(cards.map((entry) => [entry.id, entry])),
    placements: {},
    subtitleIds: new Set(),
    state: createTimelineState(),
    ...patch,
  });
}

function freeze<T>(value: T): T {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) freeze(child);
  }
  return value;
}

function uniqueOwners(state: TimelineState) {
  const owned = state.groups.flatMap((group) => group.tracks);
  expect(new Set(owned).size).toBe(owned.length);
  expect(state.groups.length).toBeLessThanOrEqual(5);
  expect(state.groups.every((group) => group.tracks.length > 0)).toBe(true);
  for (const kind of timelineTrackKinds) {
    const group = state.groups.find((entry) => entry.tracks.includes(kind));
    expect(timelineOwner(state, kind)).toBe(group?.id ?? timelineTrackNodeId(kind));
  }
}

function segmentFor(result: TimelineModel, id: string) {
  return result.segments.find((segment) => segment.id === result.items.get(id)?.segmentId)!;
}

test("timeline defaults have five detachable tracks and independent finite geometry", () => {
  const state = createTimelineState();
  expect(state).toMatchObject({ enabled: true, assignments: {}, focusMs: 0 });
  expect(state.groups).toEqual([{
    id: main,
    title: "",
    tracks: [...timelineTrackKinds],
    position: { x: 464, y: 0 },
    size: { width: 900, height: 824 },
    mode: "fragments",
    pixelsPerSecond: 48,
  }]);
  const bodies = [152, 172, 104, 124, 188];
  timelineTrackKinds.forEach((kind, index) => {
    expect(state.tracks[kind]).toEqual({
      position: { x: 1440, y: index * 300 },
      size: { width: 900, height: TIMELINE_TRACK_CHROME + bodies[index]! },
      collapsed: false,
      mode: "fragments",
      pixelsPerSecond: 48,
    });
    expect(timelineOwner(state, kind)).toBe(main);
  });
  const position = { x: -120, y: 50 };
  const custom = createTimelineState(position);
  expect(custom.groups[0]!.position).toEqual(position);
  expect(custom.groups[0]!.position).not.toBe(position);
  expect(custom.tracks.notes).not.toBe(state.tracks.notes);
  expect(createTimelineState({ x: Infinity, y: NaN }).groups[0]!.position).toEqual({ x: 464, y: 0 });
});

test("detach inherits group presentation, preserves saved size/collapse and rejoins once", () => {
  let original = assignTimelineItem(createTimelineState(), "note:assigned", "ai");
  original = patchTimelineView(original, main, {
    position: { x: 20, y: 30 }, size: { width: 1000, height: 800 }, mode: "time", pixelsPerSecond: 72,
  });
  original = patchTimelineView(original, timelineTrackNodeId("frames"), {
    position: { x: 1, y: 2 }, size: { width: 700, height: 350 },
  });
  original = freeze(setTimelineTrackCollapsed(original, "frames", true));
  const detached = detachTimelineTrack(original, "frames");
  expect(detached.groups[0]!.tracks).toEqual(["subtitles", "words", "notes", "ai"]);
  expect(detached.tracks.frames).toMatchObject({
    position: { x: 1052, y: 62 }, size: { width: 700, height: 350 },
    collapsed: true, mode: "time", pixelsPerSecond: 72,
  });
  expect(detached.assignments).toBe(original.assignments);
  expect(detached.tracks.notes).toBe(original.tracks.notes);
  expect(original.groups[0]!.tracks).toEqual([...timelineTrackKinds]);
  expect(timelineOwner(detached, "frames")).toBe(timelineTrackNodeId("frames"));
  expect(detachTimelineTrack(detached, "frames")).toBe(detached);
  const rejoined = joinTimelineTrack(detached, "frames", main);
  expect(rejoined.groups[0]!.tracks).toEqual(["subtitles", "words", "notes", "ai", "frames"]);
  expect(rejoined.tracks).toBe(detached.tracks);
  expect(joinTimelineTrack(rejoined, "frames", main)).toBe(rejoined);
  expect(joinTimelineTrack(detached, "frames", "timeline-group:missing")).toBe(detached);
  const moved = detachTimelineTrack(rejoined, "frames", { x: -10, y: 400 });
  expect(moved.tracks.frames.position).toEqual({ x: -10, y: 400 });
  uniqueOwners(moved);
});

test("detaching the last track removes its empty group and keeps standalone positions", () => {
  const state = decodeTimelineState({ groups: [{ id: main, tracks: ["notes"] }] })!;
  const detached = detachTimelineTrack(freeze(state), "notes", { x: 10, y: 20 });
  expect(detached.groups).toEqual([]);
  expect(detachTimelineTrack(detached, "notes")).toBe(detached);
  const moved = detachTimelineTrack(detached, "notes", { x: 30, y: 40 });
  expect(moved.groups).toBe(detached.groups);
  expect(moved.tracks.notes.position).toEqual({ x: 30, y: 40 });
  uniqueOwners(moved);
});

test("recombining tracks from multiple containers preserves unchosen groups and track data", () => {
  const original = freeze(assignTimelineItem(createTimelineState(), "note:free", null));
  const detached = detachTimelineTrack(original, "words", { x: 12, y: 34 });
  const paired = combineTimelineTracks(detached, ["ai", "notes", "ai"], "timeline-group:pair", "Pair", { x: 50, y: 60 });
  expect(paired.groups.map((group) => group.tracks)).toEqual([["frames", "subtitles"], ["ai", "notes"]]);
  expect(paired.groups[1]).toMatchObject({
    title: "Pair", position: { x: 50, y: 60 }, mode: "fragments", pixelsPerSecond: 48,
    size: { width: 900, height: paired.tracks.ai.size.height + paired.tracks.notes.size.height },
  });
  expect(paired.tracks).toBe(detached.tracks);
  const third = combineTimelineTracks(paired, ["frames", "ai"], "timeline-group:third", "", { x: 100, y: 200 });
  expect(third.groups.map((group) => group.tracks)).toEqual([["subtitles"], ["notes"], ["frames", "ai"]]);
  expect(third.groups[0]!.position).toBe(paired.groups[0]!.position);
  expect(third.groups[1]!.position).toBe(paired.groups[1]!.position);
  expect(third.tracks.words.position).toEqual({ x: 12, y: 34 });
  const joined = joinTimelineTrack(third, "notes", "timeline-group:third");
  expect(joined.groups.map((group) => group.tracks)).toEqual([["subtitles"], ["frames", "ai", "notes"]]);
  expect(joined.groups[0]).toBe(third.groups[0]);
  expect(joined.assignments).toBe(original.assignments);
  for (const state of [original, detached, paired, third, joined]) uniqueOwners(state);
});

test("combine requires distinct valid tracks and a new bounded ID, with bounded group heights", () => {
  const state = createTimelineState();
  const position = { x: 0, y: 0 };
  for (const kinds of [[], ["notes"], ["notes", "notes"], ["notes", "unknown"]]) {
    expect(combineTimelineTracks(state, kinds as TimelineTrackKind[], "timeline-group:new", "", position)).toBe(state);
  }
  for (const id of [main, "wrong:new", `timeline-group:${"x".repeat(160)}`]) {
    expect(combineTimelineTracks(state, ["notes", "ai"], id, "", position)).toBe(state);
  }
  let small = patchTimelineView(state, timelineTrackNodeId("notes"), { size: { width: 400, height: 120 } });
  small = patchTimelineView(small, timelineTrackNodeId("ai"), { size: { width: 400, height: 120 } });
  expect(combineTimelineTracks(small, ["notes", "ai"], "timeline-group:small", "", position).groups.at(-1)!.size.height).toBe(260);
  let big = patchTimelineView(state, timelineTrackNodeId("notes"), { size: { width: 400, height: 1200 } });
  big = patchTimelineView(big, timelineTrackNodeId("ai"), { size: { width: 400, height: 1200 } });
  expect(combineTimelineTracks(big, ["notes", "ai"], "timeline-group:big", "", position).groups.at(-1)!.size.height).toBe(1200);
});

test("view, ordering, collapse and assignment patches are immutable and invalid targets are no-ops", () => {
  const state = freeze(createTimelineState());
  expect(patchTimelineView(state, "missing", { title: "No" })).toBe(state);
  expect(patchTimelineView(state, main, {})).toBe(state);
  expect(patchTimelineView(state, timelineTrackNodeId("notes"), { title: "Ignored" })).toBe(state);
  const patched = patchTimelineView(state, main, {
    title: "Reading", position: { x: Infinity, y: -15 }, size: { width: 12, height: 9000 }, pixelsPerSecond: 999,
  });
  expect(patched.groups[0]).toMatchObject({
    title: "Reading", position: { x: 464, y: -15 }, size: { width: 420, height: 2400 }, pixelsPerSecond: 240,
  });
  const track = patchTimelineView(patched, timelineTrackNodeId("notes"), {
    position: { x: NaN, y: -Infinity }, size: { width: 9999, height: 0 }, mode: "time", pixelsPerSecond: -1,
  });
  expect(track.tracks.notes).toMatchObject({
    position: { x: 1440, y: 900 }, size: { width: 2400, height: 120 }, mode: "time", pixelsPerSecond: 8,
  });
  expect(patchTimelineView(track, timelineTrackNodeId("notes"), { pixelsPerSecond: Infinity })).toBe(track);
  const reordered = reorderTimelineTrack(track, main, "ai", -100);
  expect(reordered.groups[0]!.tracks).toEqual(["ai", "frames", "subtitles", "words", "notes"]);
  expect(reorderTimelineTrack(reordered, main, "ai", -1)).toBe(reordered);
  expect(reorderTimelineTrack(reordered, main, "ai", Infinity)).toBe(reordered);
  expect(reorderTimelineTrack(reordered, main, "ai", 1.5)).toBe(reordered);
  expect(reorderTimelineTrack(reordered, "missing", "ai", 1)).toBe(reordered);
  expect(reorderTimelineTrack(reordered, main, "unknown" as TimelineTrackKind, 1)).toBe(reordered);
  const last = reorderTimelineTrack(reordered, main, "ai", 100);
  expect(last.groups[0]!.tracks).toEqual([...timelineTrackKinds]);
  const collapsed = setTimelineTrackCollapsed(last, "notes", true);
  expect(collapsed.tracks.notes.collapsed).toBe(true);
  expect(setTimelineTrackCollapsed(collapsed, "notes", true)).toBe(collapsed);
  expect(collapsed.groups).toBe(last.groups);
  const assigned = assignTimelineItem(collapsed, "note:one", "ai");
  expect(assigned.groups).toBe(collapsed.groups);
  expect(assignTimelineItem(assigned, "note:one", "ai")).toBe(assigned);
  expect(assignTimelineItem(assigned, "note:one", null).assignments["note:one"]).toBeNull();
  for (const id of ["plain", "__proto__", "constructor", "prototype"])
    expect(assignTimelineItem(assigned, id, "notes")).toBe(assigned);
  expect(assignTimelineItem(assigned, "note:two", "unknown" as TimelineTrackKind)).toBe(assigned);
  expect(state.assignments).toEqual({});
  expect(state.groups[0]!.tracks).toEqual([...timelineTrackKinds]);
});

test("codec rejects invalid roots but defaults absent or malformed subfields", () => {
  for (const raw of [undefined, null, false, 0, "{}", [], new Date(), Object.create({ groups: [] })])
    expect(decodeTimelineState(raw)).toBeUndefined();
  expect(decodeTimelineState({})).toEqual(createTimelineState());
  expect(decodeTimelineState({ enabled: "yes", groups: "bad", tracks: [], assignments: 5 })).toEqual(createTimelineState());
  expect(decodeTimelineState({ enabled: false })!.enabled).toBe(false);
  expect(decodeTimelineState(Object.create(null))).toEqual(createTimelineState());
  for (const focusMs of [-1, 1.5, Infinity, NaN, Number.MAX_SAFE_INTEGER + 1, "12"])
    expect(decodeTimelineState({ focusMs })!.focusMs).toBe(0);
  expect(decodeTimelineState({ focusMs: Number.MAX_SAFE_INTEGER })!.focusMs).toBe(Number.MAX_SAFE_INTEGER);
});

test("codec keeps first track ownership, rejects duplicate/invalid groups, and accepts all-detached state", () => {
  const raw = freeze({
    groups: [
      null,
      { id: "bad", tracks: ["ai"] },
      { id: `timeline-group:${"x".repeat(160)}`, tracks: ["words"] },
      { id: "timeline-group:a", tracks: ["subtitles", "subtitles", "notes", "unknown"] },
      { id: "timeline-group:a", tracks: ["ai"] },
      { id: "timeline-group:b", tracks: ["notes", "frames"] },
      { id: "timeline-group:empty", tracks: ["unknown", "subtitles"] },
      { id: "timeline-group:c", tracks: ["words", "ai"] },
    ],
  });
  const decoded = decodeTimelineState(raw)!;
  expect(decoded.groups.map(({ id, tracks }) => ({ id, tracks }))).toEqual([
    { id: "timeline-group:a", tracks: ["subtitles", "notes"] },
    { id: "timeline-group:b", tracks: ["frames"] },
    { id: "timeline-group:c", tracks: ["words", "ai"] },
  ]);
  uniqueOwners(decoded);
  expect(raw.groups).toHaveLength(8);
  const detached = decodeTimelineState({ groups: [] })!;
  expect(detached.groups).toEqual([]);
  expect(Object.keys(detached.tracks)).toEqual([...timelineTrackKinds]);
  uniqueOwners(detached);
  const five = decodeTimelineState({
    groups: [...timelineTrackKinds, ...timelineTrackKinds].map((kind, index) => ({ id: `timeline-group:${index}`, tracks: [kind] })),
  })!;
  expect(five.groups).toHaveLength(5);
  uniqueOwners(five);
});

test("codec clamps finite geometry and normalizes every track without mutating input", () => {
  const raw = freeze({
    groups: [{
      id: main, tracks: ["notes"], title: 5, position: { x: Infinity, y: -22 },
      size: { width: 100, height: Infinity }, mode: "unknown", pixelsPerSecond: 999,
    }],
    tracks: {
      notes: { position: { x: NaN, y: 333 }, size: { width: 9999, height: 0 }, mode: "time", pixelsPerSecond: -8, collapsed: true },
      frames: { position: { x: 12, y: -Infinity }, size: { width: -10, height: 9999 }, pixelsPerSecond: NaN, collapsed: "yes" },
      unknown: { collapsed: true },
    },
  });
  const decoded = decodeTimelineState(raw)!;
  expect(decoded.groups[0]).toMatchObject({
    title: "", position: { x: 464, y: -22 }, size: { width: 420, height: 824 }, mode: "fragments", pixelsPerSecond: 240,
  });
  expect(decoded.tracks.notes).toMatchObject({
    position: { x: 1440, y: 333 }, size: { width: 2400, height: 120 }, mode: "time", pixelsPerSecond: 8, collapsed: true,
  });
  expect(decoded.tracks.frames).toMatchObject({
    position: { x: 12, y: 0 }, size: { width: 320, height: 1200 }, pixelsPerSecond: 48, collapsed: false,
  });
  expect(decoded.tracks.words).toEqual(createTimelineState().tracks.words);
  expect(Object.keys(decoded.tracks)).toEqual([...timelineTrackKinds]);
  expect(raw.groups[0]!.size.height).toBe(Infinity);
  expect(decoded.groups[0]!.position).not.toBe(raw.groups[0]!.position);
  expect(decodeTimelineState(JSON.parse(JSON.stringify(decoded)))).toEqual(decoded);
});

test("codec rejects special keys, inherited values and accessors while preserving valid assignments", () => {
  const assignments = JSON.parse('{"__proto__":{"polluted":true},"constructor":"ai","prototype":"notes","plain":"words","note:one":"ai","note:free":null,"note:bad":"other","note:number":5}');
  let accessed = false;
  Object.defineProperty(assignments, "note:getter", { enumerable: true, get() { accessed = true; return "notes"; } });
  const raw = JSON.parse('{"__proto__":{"enabled":false},"constructor":{"prototype":{"polluted":true}}}');
  raw.assignments = assignments;
  const decoded = decodeTimelineState(raw)!;
  expect(decoded.enabled).toBe(true);
  expect(decoded.assignments).toEqual({ "note:one": "ai", "note:free": null });
  expect(Object.getPrototypeOf(decoded.assignments)).toBe(Object.prototype);
  expect(Object.prototype.hasOwnProperty.call(decoded, "__proto__")).toBe(false);
  expect(Object.prototype.hasOwnProperty.call(Object.prototype, "polluted")).toBe(false);
  expect(accessed).toBe(false);
  expect(decodeTimelineState({ assignments: Object.create({ "note:inherited": "ai" }) })!.assignments).toEqual({});
});

test("codec caps retained assignments at fifty thousand", () => {
  const assignments: Record<string, unknown> = { plain: "notes", "note:invalid": "invalid" };
  for (let index = 0; index < 50_005; index++) assignments[`note:${index}`] = index % 2 ? null : "notes";
  const decoded = decodeTimelineState({ assignments })!;
  expect(Object.keys(decoded.assignments)).toHaveLength(50_000);
  expect(decoded.assignments["note:0"]).toBe("notes");
  expect(decoded.assignments["note:49999"]).toBeNull();
  expect(decoded.assignments["note:50000"]).toBeUndefined();
  expect(Object.keys(assignments)).toHaveLength(50_007);
});

test("model classifies explicit content, never promotes covers/diagrams, and keeps chapters separate", () => {
  const cards = freeze([
    card("cue:one", "frame", { startMs: 1000, endMs: 3000 }),
    card("word:one", "word", { startMs: 1500 }),
    card("note:ai"),
    card("answer:one", "answer", { sourceUrl: undefined }),
    card("frame:image", "frame", { imageUrl: "/frame.jpg", startMs: 1800 }),
    card("frame:block", "frame", { startMs: 1900 }),
    card("note:diagram", "note", { imageUrl: "/diagram.svg", startMs: 2000 }),
    card("timestamp:one", "timestamp", { startMs: 2100 }),
    card("highlight:one", "highlight", { startMs: 2200 }),
    card("note:one"),
    card("video:cover", "video", { imageUrl: "/cover.jpg" }),
    card("chapter:one", "chapter", { startMs: 1000 }),
    card("frame:no-image", "frame", { startMs: 2000 }),
    card("frame:removed", "frame", { startMs: 2000, imageUrl: "/old.jpg" }),
    card("note:hidden"),
    card("note:free"),
    card("word:other", "word", { sourceUrl: otherUrl }),
    card("word:unattributed", "word", { sourceUrl: undefined }),
  ]);
  const placements: Record<string, Placement> = freeze({
    "word:one": { composition: composition([{ id: "ai:word", type: "ai", text: "Word stays a word" }]) },
    "note:ai": { composition: composition([{ id: "ai:note", type: "ai", text: "Question", detail: "Answer" }]) },
    "frame:block": { composition: composition([{ id: "image:frame", type: "image", text: "", url: "/local-frame.jpg" }]) },
    "frame:removed": { composition: composition([]) },
    "note:hidden": { hidden: true },
    "note:one": { position: { x: 20, y: 30 }, note: "Local note" },
  });
  const result = model(cards, { placements, subtitleIds: new Set(["cue:one"]), state: assignTimelineItem(createTimelineState(), "note:free", null) });
  expect(result.tracks.subtitles.map((item) => item.id)).toEqual(["cue:one"]);
  expect(result.tracks.words.map((item) => item.id)).toEqual(["word:one"]);
  expect(result.tracks.frames.map((item) => item.id)).toEqual(["frame:image", "frame:block"]);
  expect(result.tracks.ai.map((item) => item.id)).toEqual(["note:ai", "answer:one"]);
  expect(result.tracks.notes.map((item) => item.id)).toEqual(["note:diagram", "timestamp:one", "highlight:one", "note:one"]);
  expect(result.chapters).toEqual([cards[11]!]);
  expect(result.chapters[0]).toBe(cards[11]);
  expect(result.items.size).toBe(10);
  for (const id of ["video:cover", "chapter:one", "frame:no-image", "frame:removed", "note:hidden", "note:free", "word:other", "word:unattributed"])
    expect(result.items.has(id)).toBe(false);
  const note = result.items.get("note:one")!;
  expect(note.card).toBe(cards[9]);
  expect(note.placement).toBe(placements["note:one"]);
  expect(note.composition).toEqual(compositionForCard(note.card, note.placement));
  expect(result.items.get("note:ai")!.composition).toBe(placements["note:ai"]!.composition);
});

test("explicit assignments override classification without hiding subtitle segmentation metadata", () => {
  const cards = [
    card("cue:one", "frame", { startMs: 1000, endMs: 2000 }),
    card("cue:hidden", "frame", { startMs: 3000, endMs: 4000 }),
    card("cue:free", "frame", { startMs: 5000, endMs: 6000 }),
    card("word:assigned", "word", { startMs: 1500 }),
  ];
  let state = assignTimelineItem(createTimelineState(), "cue:one", "notes");
  state = assignTimelineItem(state, "word:assigned", "frames");
  state = assignTimelineItem(state, "cue:free", null);
  const result = model(cards, { state, subtitleIds: new Set(cards.slice(0, 3).map((entry) => entry.id)), placements: { "cue:hidden": { hidden: true } } });
  expect(result.tracks.subtitles).toEqual([]);
  expect(result.tracks.notes[0]!.id).toBe("cue:one");
  expect(result.tracks.frames[0]!.id).toBe("word:assigned");
  expect(result.segments).toHaveLength(1);
  expect(result.segments[0]!.cueIds).toEqual(["cue:one"]);
  expect(result.items.get("word:assigned")!.segmentId).toBe(result.items.get("cue:one")!.segmentId);
});

test("bilingual pairs share stable source-time segments; gaps, exact boundaries and untimed items remain distinct", () => {
  const cues = freeze([
    card("cue:en", "frame", { startMs: 1000, endMs: 9000, text: "An original sentence", language: "en" }),
    card("cue:zh", "frame", { startMs: 1000, endMs: 3000, text: "原始句子", language: "zh" }),
    card("cue:short", "frame", { startMs: 5000, endMs: 5500 }),
    card("cue:no-end", "frame", { startMs: 10000 }),
    card("cue:last", "frame", { startMs: 20000, endMs: 19000 }),
  ]);
  const cards = [...cues,
    card("note:before", "note", { startMs: 500 }),
    card("word:inside", "word", { startMs: 4999 }),
    card("word:next", "word", { startMs: 5000 }),
    card("word:exact-end", "word", { startMs: 5500 }),
    card("note:gap", "note", { startMs: 7000, endMs: 15000 }),
    card("note:gap-peer", "note", { startMs: 7000, endMs: 8000 }),
    card("note:no-end-inside", "note", { startMs: 15000 }),
    card("word:after", "word", { startMs: 25000 }),
    card("note:untimed", "note", { sourceUrl: undefined }),
    card("answer:untimed", "answer", { sourceUrl: undefined }),
  ];
  const result = model(cards, { subtitleIds: new Set(cues.map((cue) => cue.id)), durationMs: 25000 });
  expect(result.segments.map(({ startMs, endMs }) => [startMs, endMs])).toEqual([
    [500, 1000], [1000, 5000], [5000, 5500], [5500, 6500], [7000, 10000],
    [10000, 20000], [20000, 25000], [25000, 26000], [undefined, undefined],
  ]);
  const pair = segmentFor(result, "cue:en");
  expect(pair.cueIds).toEqual(["cue:en", "cue:zh"]);
  expect(segmentFor(result, "cue:zh")).toBe(pair);
  expect(segmentFor(result, "word:inside")).toBe(pair);
  expect(segmentFor(result, "word:next")).toBe(segmentFor(result, "cue:short"));
  expect(segmentFor(result, "word:exact-end").cueIds).toEqual([]);
  expect(segmentFor(result, "note:gap").startMs).toBe(7000);
  expect(segmentFor(result, "note:gap-peer")).toBe(segmentFor(result, "note:gap"));
  expect(segmentFor(result, "note:no-end-inside")).toBe(segmentFor(result, "cue:no-end"));
  expect(segmentFor(result, "note:untimed")).toBe(segmentFor(result, "answer:untimed"));
  expect(result.items.get("note:untimed")!.startMs).toBeUndefined();
  expect(result.items.get("answer:untimed")!.endMs).toBeUndefined();
  expect(result.items.get("note:gap")!.endMs).toBe(15000);
  expect(result.items.get("cue:en")!.endMs).toBe(9000);
  expect(result.items.get("cue:en")!.card).toBe(cues[0]);
  expect(cues[0]!.text).toBe("An original sentence");
  expect(cues[1]!.text).toBe("原始句子");
  expect(cues[3]!.endMs).toBeUndefined();
  expect(result.durationMs).toBe(26000);
  const reversed = model([...cards].reverse(), { subtitleIds: new Set(cues.map((cue) => cue.id)), durationMs: 25000 });
  expect(reversed.segments.map((segment) => segment.id)).toEqual(result.segments.map((segment) => segment.id));
});

test("paired cue ends use the longest valid endpoint, and clipped display bounds do not shorten duration", () => {
  const cues = [
    card("cue:short", "frame", { startMs: 0, endMs: 1500 }),
    card("cue:long", "frame", { startMs: 0, endMs: 2500 }),
    card("cue:overlap", "frame", { startMs: 5000, endMs: 12000 }),
    card("cue:next", "frame", { startMs: 8000, endMs: 9000 }),
  ];
  const result = model([...cues, card("note:inside", "note", { startMs: 2499 }), card("note:end", "note", { startMs: 2500 })], {
    subtitleIds: new Set(cues.map((cue) => cue.id)), durationMs: 10000,
  });
  expect(segmentFor(result, "cue:short").endMs).toBe(2500);
  expect(segmentFor(result, "note:inside").cueIds).toHaveLength(2);
  expect(segmentFor(result, "note:end").cueIds).toEqual([]);
  expect(segmentFor(result, "cue:overlap").endMs).toBe(8000);
  expect(result.items.get("cue:overlap")!.endMs).toBe(12000);
  expect(result.durationMs).toBe(12000);
});

test("missing cue endpoints use next cue, supplied duration, then a display-only fallback", () => {
  const cues = freeze([
    card("cue:first", "frame", { startMs: 1000 }),
    card("cue:last", "frame", { startMs: 3000, endMs: Infinity }),
  ]);
  const subtitleIds = new Set(cues.map((cue) => cue.id));
  const supplied = model(cues, { subtitleIds, durationMs: 6000 });
  expect(supplied.segments.map((segment) => segment.endMs)).toEqual([3000, 6000]);
  const fallback = model(cues, { subtitleIds });
  expect(fallback.segments.map((segment) => segment.endMs)).toEqual([3000, 4000]);
  expect(fallback.items.get("cue:first")!.endMs).toBeUndefined();
  expect(fallback.items.get("cue:last")!.endMs).toBeUndefined();
  expect(cues[0]!.endMs).toBeUndefined();
  expect(cues[1]!.endMs).toBe(Infinity);
});

test("without subtitles, real moments and one untimed bucket remain usable; empty models invent nothing", () => {
  const cards = [
    card("note:later", "note", { startMs: 8000, endMs: 9000 }),
    card("word:first", "word", { startMs: 2000 }),
    card("note:peer", "note", { startMs: 2000, endMs: 2500 }),
    card("note:untimed", "note", { sourceUrl: undefined }),
    card("answer:untimed", "answer", { sourceUrl: undefined }),
  ];
  const result = model(cards, { durationMs: 12000 });
  expect(result.segments.map(({ startMs, endMs, cueIds }) => ({ startMs, endMs, cueIds }))).toEqual([
    { startMs: 2000, endMs: 2500, cueIds: [] },
    { startMs: 8000, endMs: 9000, cueIds: [] },
    { startMs: undefined, endMs: undefined, cueIds: [] },
  ]);
  expect(result.items.get("word:first")!.endMs).toBeUndefined();
  expect(result.items.get("word:first")!.segmentId).toBe(result.items.get("note:peer")!.segmentId);
  expect(result.durationMs).toBe(12000);
  expect(result.tracks.notes.map((item) => item.id)).toEqual(["note:peer", "note:later", "note:untimed"]);
  const empty = model([card("video:one", "video"), card("chapter:one", "chapter", { startMs: 5000 })], { durationMs: 10000 });
  expect(empty.items.size).toBe(0);
  expect(empty.segments).toEqual([]);
  expect(empty.chapters).toHaveLength(1);
  for (const mode of ["fragments", "time"] as const)
    expect(timelineProjection(empty, mode)).toEqual({ columns: [], width: 320, ticks: [] });
});

test("local source blocks override time and URL; cross-video or multiple-source content is excluded", () => {
  const cards = freeze([
    card("note:moved-here", "note", { sourceUrl: otherUrl, startMs: 1000, endMs: 9000 }),
    card("note:moved-away", "note", { startMs: 1000 }),
    card("note:time-only", "note", { startMs: 1000 }),
    card("note:cleared", "note", { startMs: 1000 }),
    card("note:invalid", "note", { startMs: 1000 }),
    card("note:no-source-block", "note", { startMs: 4000, endMs: 4500 }),
    card("note:multiple", "note", { startMs: 1000 }),
    card("note:foreign-local", "note", { sourceUrl: otherUrl }),
    card("answer:local", "answer", { sourceUrl: undefined }),
  ]);
  const placements: Record<string, Placement> = freeze({
    "note:moved-here": { composition: composition([{ id: "source:here", type: "source", text: "", url: sourceUrl, startMs: 8000 }]) },
    "note:moved-away": { composition: composition([{ id: "source:away", type: "source", text: "", url: otherUrl, startMs: 8000 }]) },
    "note:time-only": { composition: composition([{ id: "source:time", type: "source", text: "", startMs: 5000 }]) },
    "note:cleared": { composition: composition([{ id: "source:cleared", type: "source", text: "", url: sourceUrl }]) },
    "note:invalid": { composition: composition([{ id: "source:invalid", type: "source", text: "", startMs: NaN }]) },
    "note:no-source-block": { composition: composition([{ id: "note:edit", type: "note", text: "Local edit" }]) },
    "note:multiple": { composition: composition([
      { id: "source:a", type: "source", text: "", url: sourceUrl, startMs: 1000 },
      { id: "source:b", type: "source", text: "", url: otherUrl, startMs: 2000 },
    ]) },
  });
  const result = model(cards, { placements });
  expect(result.items.get("note:moved-here")).toMatchObject({ startMs: 8000, endMs: 9000 });
  expect(result.items.get("note:moved-here")!.card).toBe(cards[0]);
  expect(result.items.get("note:moved-here")!.placement).toBe(placements["note:moved-here"]);
  expect(result.items.get("note:moved-here")!.composition).toBe(placements["note:moved-here"]!.composition);
  expect(result.items.get("note:time-only")!.startMs).toBe(5000);
  expect(result.items.get("note:no-source-block")).toMatchObject({ startMs: 4000, endMs: 4500 });
  for (const id of ["note:cleared", "note:invalid", "answer:local"]) {
    expect(result.items.get(id)!.startMs).toBeUndefined();
    expect(segmentFor(result, id).startMs).toBeUndefined();
  }
  for (const id of ["note:moved-away", "note:multiple", "note:foreign-local"])
    expect(result.items.has(id)).toBe(false);
  expect(cards[0]).toMatchObject({ sourceUrl: otherUrl, startMs: 1000, endMs: 9000 });
});

test("invalid material times never become zero and all display durations stay finite", () => {
  const cards = [
    card("note:infinite", "note", { startMs: Infinity, endMs: Infinity }),
    card("note:negative", "note", { startMs: -1, endMs: -5 }),
    card("note:nan", "note", { startMs: NaN }),
    card("note:valid-zero", "note", { startMs: 0, endMs: 250 }),
    card("note:backward", "note", { startMs: 1000, endMs: 900 }),
    card("cue:untimed", "frame", { startMs: NaN }),
  ];
  const result = model(cards, { durationMs: Infinity, subtitleIds: new Set(["cue:untimed"]) });
  for (const id of ["note:infinite", "note:negative", "note:nan", "cue:untimed"]) {
    expect(result.items.get(id)!.startMs).toBeUndefined();
    expect(segmentFor(result, id).startMs).toBeUndefined();
  }
  expect(result.items.get("note:valid-zero")!.startMs).toBe(0);
  expect(result.items.get("note:backward")!.endMs).toBeUndefined();
  expect(segmentFor(result, "cue:untimed").cueIds).toEqual(["cue:untimed"]);
  expect(Number.isFinite(result.durationMs)).toBe(true);
  expect(result.durationMs).toBeGreaterThanOrEqual(1000);
  expect(result.segments.filter((segment) => segment.startMs !== undefined).every((segment) => Number.isFinite(segment.endMs))).toBe(true);
});

test("moving, regrouping and collapsing tracks never rewrite source content, references or timing", () => {
  const cards = freeze([
    card("cue:one", "frame", { startMs: 1000, endMs: 3000 }),
    card("frame:one", "frame", { startMs: 2000, imageUrl: "/frame.jpg" }),
    card("word:one", "word", { startMs: 2200 }),
    card("note:one", "note", { sourceUrl: undefined }),
    card("answer:one", "answer", { sourceUrl: undefined }),
  ]);
  const placements: Record<string, Placement> = {};
  for (const entry of cards) placements[entry.id] = { composition: compositionForCard(entry, {}), position: { x: 5, y: 10 } };
  freeze(placements);
  const initial = freeze(createTimelineState());
  const before = model(cards, { state: initial, placements, subtitleIds: new Set(["cue:one"]) });
  let moved = detachTimelineTrack(initial, "frames", { x: 100, y: 200 });
  moved = combineTimelineTracks(moved, ["notes", "ai"], "timeline-group:thinking", "Thinking", { x: -50, y: 600 });
  moved = patchTimelineView(moved, main, { mode: "time", pixelsPerSecond: 96 });
  moved = joinTimelineTrack(moved, "frames", "timeline-group:thinking");
  moved = reorderTimelineTrack(moved, "timeline-group:thinking", "frames", -2);
  moved = setTimelineTrackCollapsed(moved, "words", true);
  const after = model(cards, { state: moved, placements, subtitleIds: new Set(["cue:one"]) });
  uniqueOwners(moved);
  expect(after.segments).toEqual(before.segments);
  expect([...after.items.keys()]).toEqual([...before.items.keys()]);
  expect(moved.assignments).toBe(initial.assignments);
  for (const entry of cards) {
    const prior = before.items.get(entry.id)!;
    const next = after.items.get(entry.id)!;
    expect(next.card).toBe(entry);
    expect(next.placement).toBe(prior.placement);
    expect(next.composition).toBe(prior.composition);
    expect([next.startMs, next.endMs, next.track, next.segmentId]).toEqual([prior.startMs, prior.endMs, prior.track, prior.segmentId]);
  }
});

test("fragments and true-time projections reuse segment IDs/data with genuine time ratios and gaps", () => {
  const cues = [
    card("cue:short", "frame", { startMs: 1000, endMs: 2000 }),
    card("cue:long", "frame", { startMs: 4000, endMs: 7000 }),
  ];
  const result = freeze(model([...cues, card("note:untimed", "note", { sourceUrl: undefined })], {
    subtitleIds: new Set(cues.map((cue) => cue.id)), durationMs: 8000,
  }));
  const fragments = timelineProjection(result, "fragments");
  const real = timelineProjection(result, "time", 100);
  expect(fragments.columns.map(({ left, width }) => [left, width])).toEqual([[0, 320], [320, 320], [640, 320]]);
  expect(real.columns.map(({ left, width }) => [left, width])).toEqual([[100, 100], [400, 300], [800, 320]]);
  expect(real.columns[1]!.width / real.columns[0]!.width).toBe(3);
  expect(real.columns[1]!.left - (real.columns[0]!.left + real.columns[0]!.width)).toBe(200);
  expect(real.width).toBe(1120);
  expect(fragments.width).toBe(960);
  for (let index = 0; index < result.segments.length; index++) {
    expect(real.columns[index]!.segment).toBe(result.segments[index]);
    expect(fragments.columns[index]!.segment).toBe(result.segments[index]);
  }
  expect(fragments.ticks).toEqual([{ timeMs: 1000, left: 0 }, { timeMs: 4000, left: 320 }]);
  expect(real.columns.at(-1)!.segment.startMs).toBeUndefined();
  for (let index = 1; index < real.ticks.length; index++)
    expect(real.ticks[index]!.left - real.ticks[index - 1]!.left).toBeGreaterThanOrEqual(80);
});

test("true time uses only a one-pixel minimum and an untimed-only board has no invented zero cue", () => {
  const tiny = model([card("note:tiny", "note", { startMs: 1000, endMs: 1001 })]);
  const projection = timelineProjection(tiny, "time");
  expect(projection.columns[0]).toMatchObject({ left: 48, width: 1 });
  const untimed = model([card("note:local", "note", { sourceUrl: undefined }), card("answer:local", "answer", { sourceUrl: undefined })]);
  expect(untimed.segments).toHaveLength(1);
  expect(untimed.segments[0]!.startMs).toBeUndefined();
  expect(untimed.segments[0]!.endMs).toBeUndefined();
  const untimedProjection = timelineProjection(untimed, "time");
  expect(untimedProjection.columns[0]!.left).toBeGreaterThan(0);
  expect(untimedProjection.columns[0]!.width).toBe(320);
  expect(untimedProjection.ticks).toEqual([]);
});

test("extremely long true-time projections uniformly reduce scale and bound finite CSS widths/ticks", () => {
  const max = Number.MAX_VALUE;
  const result = model([
    card("note:early", "note", { startMs: max / 4, endMs: max / 2 }),
    card("note:late", "note", { startMs: max * 0.75, endMs: max }),
    card("note:untimed", "note", { sourceUrl: undefined }),
  ], { durationMs: max });
  expect(result.durationMs).toBe(max);
  const projection = timelineProjection(result, "time", 240);
  expect(projection.width).toBeLessThanOrEqual(10_000_000);
  expect(projection.width).toBeGreaterThan(9_000_000);
  expect(projection.columns[1]!.left / projection.columns[0]!.left).toBeCloseTo(3, 8);
  expect(projection.columns[1]!.width / projection.columns[0]!.width).toBeCloseTo(1, 8);
  expect(projection.columns.at(-1)!.width).toBe(320);
  expect(projection.columns.every((column) => Number.isFinite(column.left) && Number.isFinite(column.width))).toBe(true);
  expect(projection.ticks.length).toBeLessThanOrEqual(2000);
  expect(projection.ticks.every((tick) => Number.isFinite(tick.left) && Number.isFinite(tick.timeMs))).toBe(true);
  for (let index = 1; index < projection.ticks.length; index++)
    expect(projection.ticks[index]!.left - projection.ticks[index - 1]!.left).toBeGreaterThanOrEqual(79.999);
  const atMaximum = timelineProjection(model([card("note:max", "note", { startMs: max })]), "time");
  expect(atMaximum.width).toBeLessThanOrEqual(10_000_000);
  expect(atMaximum.columns[0]!.width).toBe(1);
});

test("projection and virtualization defend against invalid scale/geometry", () => {
  const result = model([card("note:one", "note", { startMs: 1000, endMs: 2000 })]);
  const normal = timelineProjection(result, "time", 48);
  for (const pixelsPerSecond of [Infinity, -Infinity, NaN])
    expect(timelineProjection(result, "time", pixelsPerSecond)).toEqual(normal);
  expect(timelineProjection(result, "time", -1)).toEqual(timelineProjection(result, "time", 8));
  expect(timelineProjection(result, "time", 999)).toEqual(timelineProjection(result, "time", 240));
  const malformed = { ...result, durationMs: Infinity, segments: [{ id: "invalid", startMs: NaN, endMs: Infinity, cueIds: [] }] };
  const safe = timelineProjection(malformed, "time", Infinity);
  expect(Number.isFinite(safe.width)).toBe(true);
  expect(safe.columns.every((column) => Number.isFinite(column.left) && Number.isFinite(column.width))).toBe(true);
  expect(safe.ticks).toEqual([]);
  for (const width of [0, -1, Infinity, NaN]) expect(visibleTimelineColumns(normal, 0, width)).toEqual([]);
  expect(visibleTimelineColumns(normal, NaN, 100, Infinity)).toEqual(normal.columns);
  expect(visibleTimelineColumns(normal, Number.MAX_VALUE, Number.MAX_VALUE, 0)).toEqual([]);
});

test("virtual windows use half-open intersections with neighboring overscan, including true-time gaps", () => {
  const result = model([
    card("note:a", "note", { startMs: 0, endMs: 1000 }),
    card("note:b", "note", { startMs: 4000, endMs: 5000 }),
    card("note:c", "note", { startMs: 8000, endMs: 9000 }),
  ]);
  const fragments = freeze(timelineProjection(result, "fragments"));
  expect(visibleTimelineColumns(fragments, 320, 320, 0)).toEqual([fragments.columns[1]!]);
  expect(visibleTimelineColumns(fragments, 320, 320)).toEqual(fragments.columns);
  expect(visibleTimelineColumns(fragments, 0, 320, 0)).toEqual([fragments.columns[0]!]);
  expect(visibleTimelineColumns(fragments, 99999, 100, 0)).toEqual([]);
  const real = timelineProjection(result, "time", 100);
  expect(visibleTimelineColumns(real, 150, 200, 0)).toEqual([]);
  expect(visibleTimelineColumns(real, 150, 200)).toEqual(real.columns.slice(0, 2));
  expect(visibleTimelineColumns(real, 400, 100, 0)[0]).toBe(real.columns[1]);
});

test("ten thousand cues plus gap materials retain bounded virtual windows in both projections", () => {
  const cards: StudyCard[] = [];
  const subtitleIds = new Set<string>();
  for (let index = 0; index < 10_000; index++) {
    const cue = card(`cue:${index}`, "frame", { startMs: index * 10000, endMs: index * 10000 + 1000 });
    cards.push(cue, card(`note:${index}`, "note", { startMs: index * 10000 + 5000 }));
    subtitleIds.add(cue.id);
  }
  const result = model(cards, { subtitleIds, durationMs: 100_000_000 });
  expect(result.segments).toHaveLength(20_000);
  expect(result.items.size).toBe(20_000);
  for (const mode of ["fragments", "time"] as const) {
    const projection = timelineProjection(result, mode);
    const visible = visibleTimelineColumns(projection, projection.width / 2, 960, 2);
    expect(visible.length).toBeGreaterThan(0);
    expect(visible.length).toBeLessThanOrEqual(12);
    expect(projection.ticks.length).toBeLessThanOrEqual(2000);
    expect(visible.every((column) => projection.columns.includes(column))).toBe(true);
    expect(visible.every((column) => result.segments.includes(column.segment))).toBe(true);
  }
  expect(result.items.get("note:5000")!.startMs).toBe(50_005_000);
  expect(segmentFor(result, "note:5000").cueIds).toEqual([]);
});
