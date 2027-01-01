import { compositionForCard, type BoardComposition } from "./blocks";
import type { CardSize, Point } from "./document";
import type { StudyCard } from "./materials";
import {
  TIMELINE_TRACK_CHROME,
  timelineTrackKinds,
  timelineTrackNodeId,
  type TimelineColumn,
  type TimelineGroup,
  type TimelineItem,
  type TimelineMode,
  type TimelineModel,
  type TimelineModelInput,
  type TimelineProjection,
  type TimelineSegment,
  type TimelineState,
  type TimelineTrackKind,
} from "./timeline-types";

const DEFAULT_PPS = 48;
const FRAGMENT_WIDTH = 320;
const DISPLAY_FALLBACK_MS = 1000;
const MAX_CSS_WIDTH = 10_000_000;
const MAX_TICKS = 2000;
const unsafeKeys = new Set(["__proto__", "prototype", "constructor"]);
const bodyHeights: Record<TimelineTrackKind, number> = {
  frames: 152,
  subtitles: 172,
  words: 104,
  notes: 124,
  ai: 188,
};

function trackRecord<T>(make: (kind: TimelineTrackKind, index: number) => T) {
  return Object.fromEntries(
    timelineTrackKinds.map((kind, index) => [kind, make(kind, index)]),
  ) as Record<TimelineTrackKind, T>;
}

function record(value: unknown): Record<string, unknown> | undefined {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return;
  const prototype = Object.getPrototypeOf(value);
  if (prototype === Object.prototype || prototype === null)
    return value as Record<string, unknown>;
}

// Read only own data properties. Unknown/special keys and inherited values never
// get copied into state; accessors are not part of the persisted JSON contract.
function own(value: object | undefined, key: string): unknown {
  if (!value || unsafeKeys.has(key)) return;
  return Object.getOwnPropertyDescriptor(value, key)?.value;
}

function isTrack(value: unknown): value is TimelineTrackKind {
  return timelineTrackKinds.includes(value as TimelineTrackKind);
}

function isGroupId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.startsWith("timeline-group:") &&
    value.length <= 160
  );
}

function isMaterialId(value: unknown): value is string {
  return typeof value === "string" && value.includes(":") && !unsafeKeys.has(value);
}

function finite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function bounded(value: unknown, fallback: number, min: number, max: number) {
  return finite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

function point(value: unknown, fallback: Point): Point {
  const row = record(value);
  const x = own(row, "x");
  const y = own(row, "y");
  return { x: finite(x) ? x : fallback.x, y: finite(y) ? y : fallback.y };
}

type View = Pick<TimelineGroup, "position" | "size" | "mode" | "pixelsPerSecond">;

function view(value: unknown, fallback: View, group: boolean): View {
  const row = record(value);
  const size = record(own(row, "size"));
  const mode = own(row, "mode");
  return {
    position: point(own(row, "position"), fallback.position),
    size: {
      width: bounded(own(size, "width"), fallback.size.width, group ? 420 : 320, 2400),
      height: bounded(own(size, "height"), fallback.size.height, group ? 180 : 120, group ? 2400 : 1200),
    },
    mode: mode === "fragments" || mode === "time" ? mode : fallback.mode,
    pixelsPerSecond: bounded(own(row, "pixelsPerSecond"), fallback.pixelsPerSecond, 8, 240),
  };
}

function sameView(a: View, b: View) {
  return (
    a.position.x === b.position.x && a.position.y === b.position.y &&
    a.size.width === b.size.width && a.size.height === b.size.height &&
    a.mode === b.mode && a.pixelsPerSecond === b.pixelsPerSecond
  );
}

export function createTimelineState(position?: Point): TimelineState {
  return {
    enabled: true,
    groups: [{
      id: "timeline-group:main",
      title: "",
      tracks: [...timelineTrackKinds],
      position: point(position, { x: 464, y: 0 }),
      size: { width: 900, height: 824 },
      mode: "fragments",
      pixelsPerSecond: DEFAULT_PPS,
    }],
    tracks: trackRecord((kind, index) => ({
      position: { x: 1440, y: index * 300 },
      size: { width: 900, height: TIMELINE_TRACK_CHROME + bodyHeights[kind] },
      collapsed: false,
      mode: "fragments" as const,
      pixelsPerSecond: DEFAULT_PPS,
    })),
    assignments: {},
    focusMs: 0,
  };
}

export function decodeTimelineState(raw: unknown): TimelineState | undefined {
  const row = record(raw);
  if (!row) return;
  const defaults = createTimelineState();
  const groups: TimelineGroup[] = [];
  const groupIds = new Set<string>();
  const claimed = new Set<TimelineTrackKind>();
  const rawGroups = own(row, "groups");
  if (Array.isArray(rawGroups)) {
    for (const value of rawGroups) {
      if (groups.length === 5) break;
      const group = record(value);
      const id = own(group, "id");
      const rawTracks = own(group, "tracks");
      if (!group || !isGroupId(id) || groupIds.has(id) || !Array.isArray(rawTracks)) continue;
      const tracks: TimelineTrackKind[] = [];
      for (const kind of rawTracks) {
        if (isTrack(kind) && !claimed.has(kind)) {
          claimed.add(kind);
          tracks.push(kind);
        }
      }
      if (!tracks.length) continue;
      groupIds.add(id);
      const title = own(group, "title");
      groups.push({
        id,
        title: typeof title === "string" ? title : "",
        tracks,
        ...view(group, defaults.groups[0]!, true),
      });
    }
  } else {
    groups.push(...defaults.groups);
  }
  const rawTrackStates = record(own(row, "tracks"));
  const tracks = trackRecord((kind) => {
    const track = record(own(rawTrackStates, kind));
    const collapsed = own(track, "collapsed");
    return {
      ...view(track, defaults.tracks[kind], false),
      collapsed: typeof collapsed === "boolean" ? collapsed : false,
    };
  });
  const assignments: TimelineState["assignments"] = {};
  const rawAssignments = record(own(row, "assignments"));
  let count = 0;
  if (rawAssignments) {
    for (const id in rawAssignments) {
      const track = own(rawAssignments, id);
      if (!isMaterialId(id) || (track !== null && !isTrack(track))) continue;
      assignments[id] = track;
      if (++count === 50_000) break;
    }
  }
  const enabled = own(row, "enabled");
  const focus = own(row, "focusMs");
  return {
    enabled: typeof enabled === "boolean" ? enabled : true,
    groups,
    tracks,
    assignments,
    focusMs: typeof focus === "number" && Number.isSafeInteger(focus) && focus >= 0 ? focus : 0,
  };
}

function withoutTracks(groups: TimelineGroup[], kinds: ReadonlySet<TimelineTrackKind>) {
  return groups.flatMap((group) => {
    const tracks = group.tracks.filter((kind) => !kinds.has(kind));
    if (tracks.length === group.tracks.length) return [group];
    return tracks.length ? [{ ...group, tracks }] : [];
  });
}

export function detachTimelineTrack(
  state: TimelineState,
  kind: TimelineTrackKind,
  position?: Point,
): TimelineState {
  if (!isTrack(kind)) return state;
  const former = state.groups.find((group) => group.tracks.includes(kind));
  if (!former && !position) return state;
  const prior = state.tracks[kind];
  const next = {
    ...prior,
    position: point(position ?? (former ? {
      x: former.position.x + former.size.width + 32,
      y: former.position.y + 32,
    } : prior.position), prior.position),
    mode: former?.mode ?? prior.mode,
    pixelsPerSecond: former?.pixelsPerSecond ?? prior.pixelsPerSecond,
  };
  if (!former && sameView(prior, next)) return state;
  return {
    ...state,
    groups: former ? withoutTracks(state.groups, new Set([kind])) : state.groups,
    tracks: { ...state.tracks, [kind]: next },
  };
}

export function joinTimelineTrack(
  state: TimelineState,
  kind: TimelineTrackKind,
  groupId: string,
): TimelineState {
  if (!isTrack(kind)) return state;
  const target = state.groups.find((group) => group.id === groupId);
  if (!target || target.tracks.includes(kind)) return state;
  const groups = withoutTracks(state.groups, new Set([kind])).map((group) =>
    group.id === groupId ? { ...group, tracks: [...group.tracks, kind] } : group,
  );
  return { ...state, groups };
}

export function combineTimelineTracks(
  state: TimelineState,
  kinds: TimelineTrackKind[],
  id: string,
  title: string,
  position: Point,
): TimelineState {
  const chosen = [...new Set(kinds.filter(isTrack))];
  if (chosen.length < 2 || !isGroupId(id) || state.groups.some((group) => group.id === id)) return state;
  const group: TimelineGroup = {
    id,
    title: typeof title === "string" ? title : "",
    tracks: chosen,
    position: point(position, { x: 464, y: 0 }),
    size: {
      width: 900,
      height: bounded(chosen.reduce((height, kind) => height + state.tracks[kind].size.height, 0), 824, 260, 1200),
    },
    mode: "fragments",
    pixelsPerSecond: DEFAULT_PPS,
  };
  return { ...state, groups: [...withoutTracks(state.groups, new Set(chosen)), group] };
}

export function patchTimelineView(
  state: TimelineState,
  id: string,
  patch: Partial<{
    position: Point;
    size: CardSize;
    mode: TimelineMode;
    pixelsPerSecond: number;
    title: string;
  }>,
): TimelineState {
  const group = state.groups.find((entry) => entry.id === id);
  if (group) {
    const fields = view(patch, group, true);
    const rawTitle = own(patch, "title");
    const title = typeof rawTitle === "string" ? rawTitle : group.title;
    if (sameView(group, fields) && title === group.title) return state;
    return {
      ...state,
      groups: state.groups.map((entry) => entry === group ? { ...group, ...fields, title } : entry),
    };
  }
  const kind = timelineTrackKinds.find((track) => timelineTrackNodeId(track) === id);
  if (!kind) return state;
  const prior = state.tracks[kind];
  const fields = view(patch, prior, false);
  return sameView(prior, fields) ? state : {
    ...state,
    tracks: { ...state.tracks, [kind]: { ...prior, ...fields } },
  };
}

export function reorderTimelineTrack(
  state: TimelineState,
  groupId: string,
  kind: TimelineTrackKind,
  offset: number,
): TimelineState {
  const group = state.groups.find((entry) => entry.id === groupId);
  if (!group || !Number.isInteger(offset)) return state;
  const from = group.tracks.indexOf(kind);
  const to = Math.max(0, Math.min(group.tracks.length - 1, from + offset));
  if (from < 0 || from === to) return state;
  const tracks = [...group.tracks];
  tracks.splice(from, 1);
  tracks.splice(to, 0, kind);
  return {
    ...state,
    groups: state.groups.map((entry) => entry === group ? { ...group, tracks } : entry),
  };
}

export function setTimelineTrackCollapsed(
  state: TimelineState,
  kind: TimelineTrackKind,
  collapsed: boolean,
): TimelineState {
  if (!isTrack(kind) || typeof collapsed !== "boolean" || state.tracks[kind].collapsed === collapsed) return state;
  return {
    ...state,
    tracks: { ...state.tracks, [kind]: { ...state.tracks[kind], collapsed } },
  };
}

export function assignTimelineItem(
  state: TimelineState,
  id: string,
  track: TimelineTrackKind | null,
): TimelineState {
  if (!isMaterialId(id) || (track !== null && !isTrack(track)) || own(state.assignments, id) === track) return state;
  return { ...state, assignments: { ...state.assignments, [id]: track } };
}

export function timelineOwner(state: TimelineState, kind: TimelineTrackKind): string {
  return state.groups.find((group) => group.tracks.includes(kind))?.id ?? timelineTrackNodeId(kind);
}

function time(value: unknown): number | undefined {
  return finite(value) && value >= 0 ? value : undefined;
}

function compareTimes(a: number | undefined, b: number | undefined) {
  if (a === undefined) return b === undefined ? 0 : 1;
  return b === undefined ? -1 : a - b;
}

function classify(card: StudyCard, composition: BoardComposition, subtitle: boolean): TimelineTrackKind | undefined {
  if (subtitle) return "subtitles";
  if (card.kind === "word") return "words";
  if (card.kind === "answer" || composition.blocks.some((block) => block.type === "ai")) return "ai";
  // compositionForCard includes material images, but honors locally removed ones.
  if (card.kind === "frame" && composition.blocks.some((block) => block.type === "image")) return "frames";
  if (card.kind === "timestamp" || card.kind === "highlight" || card.kind === "note") return "notes";
}

function displayEnd(start: number, end?: number, next?: number, duration?: number) {
  const fallback = start + DISPLAY_FALLBACK_MS;
  const bound = end !== undefined && end > start ? end
    : next !== undefined && next > start ? next
    : duration !== undefined && duration > start ? duration
    : Number.isFinite(fallback) ? fallback : start;
  return next === undefined ? bound : Math.min(bound, next);
}

// First index for which the (monotone) predicate is true.
function lowerBound(length: number, after: (index: number) => boolean) {
  let lo = 0;
  let hi = length;
  while (lo < hi) {
    const mid = lo + Math.floor((hi - lo) / 2);
    if (after(mid)) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

export function buildTimelineModel(input: TimelineModelInput): TimelineModel {
  const suppliedDuration = time(input.durationMs);
  const model: TimelineModel = {
    sourceUrl: input.sourceUrl,
    durationMs: suppliedDuration ?? 0,
    segments: [],
    chapters: [],
    items: new Map(),
    tracks: trackRecord(() => [] as TimelineItem[]),
  };
  const chapters: { card: StudyCard; startMs?: number }[] = [];
  const cues = new Map<number, { startMs: number; endMs?: number; cueIds: string[] }>();
  for (const card of input.cards.values()) {
    const placement = input.placements[card.id] ?? {};
    const assignment = own(input.state.assignments, card.id);
    if (placement.hidden || assignment === null || card.kind === "video") continue;
    const composition = compositionForCard(card, placement);
    const sources = composition.blocks.filter((block) => block.type === "source");
    const sourceUrl = sources.find((block) => block.url !== undefined)?.url ?? card.sourceUrl;
    if (
      (sourceUrl === undefined ? card.kind !== "note" && card.kind !== "answer" : sourceUrl !== input.sourceUrl) ||
      sources.some((block) => block.url !== undefined && block.url !== input.sourceUrl)
    ) continue;
    // A source block owns its timestamp, including a locally cleared timestamp.
    // Blocks have no end field; a still-valid original endpoint is retained.
    const startMs = time(sources.length ? sources[0]!.startMs : card.startMs);
    const rawEnd = time(card.endMs);
    const endMs = rawEnd !== undefined && (startMs === undefined || rawEnd >= startMs) ? rawEnd : undefined;
    if (card.kind === "chapter") {
      chapters.push({ card, startMs });
      model.durationMs = Math.max(model.durationMs, startMs ?? 0, endMs ?? 0);
      continue;
    }
    const subtitle = input.subtitleIds.has(card.id);
    const track = isTrack(assignment) ? assignment : classify(card, composition, subtitle);
    if (!track) continue;
    const item: TimelineItem = { id: card.id, card, placement, composition, track, segmentId: "", startMs, endMs };
    model.items.set(item.id, item);
    model.tracks[track].push(item);
    model.durationMs = Math.max(model.durationMs, startMs ?? 0, endMs ?? 0);
    if (subtitle && startMs !== undefined) {
      let cue = cues.get(startMs);
      if (!cue) {
        cue = { startMs, cueIds: [] };
        cues.set(startMs, cue);
      }
      cue.cueIds.push(item.id);
      if (endMs !== undefined && endMs > startMs)
        cue.endMs = Math.max(cue.endMs ?? endMs, endMs);
    }
  }
  const orderedCues = [...cues.values()].sort((a, b) => a.startMs - b.startMs);
  const cueSegments: TimelineSegment[] = orderedCues.map((cue, index) => ({
    id: `timeline-segment:subtitle:${cue.startMs}`,
    startMs: cue.startMs,
    endMs: displayEnd(cue.startMs, cue.endMs, orderedCues[index + 1]?.startMs, suppliedDuration),
    cueIds: cue.cueIds,
  }));
  const moments = new Map<number, TimelineSegment>();
  let untimed: TimelineSegment | undefined;
  for (const item of model.items.values()) {
    if (item.startMs === undefined) {
      untimed ??= { id: "timeline-segment:untimed", cueIds: [] };
      if (input.subtitleIds.has(item.id)) untimed.cueIds.push(item.id);
      item.segmentId = untimed.id;
      continue;
    }
    const index = lowerBound(cueSegments.length, (i) => cueSegments[i]!.startMs! > item.startMs!) - 1;
    const cue = cueSegments[index];
    // Half-open intervals put an exact end boundary in a gap or the next cue.
    if (cue && (item.startMs === cue.startMs || item.startMs < cue.endMs!)) {
      item.segmentId = cue.id;
      continue;
    }
    let moment = moments.get(item.startMs);
    if (!moment) {
      moment = { id: `timeline-segment:moment:${item.startMs}`, startMs: item.startMs, cueIds: [] };
      moments.set(item.startMs, moment);
    }
    if (item.endMs !== undefined && item.endMs > item.startMs)
      moment.endMs = Math.max(moment.endMs ?? item.endMs, item.endMs);
    item.segmentId = moment.id;
  }
  model.segments = [...cueSegments, ...moments.values()].sort((a, b) => a.startMs! - b.startMs!);
  for (let index = 0; index < model.segments.length; index++) {
    const segment = model.segments[index]!;
    // This bound is display-only. Neither material endpoints nor item references
    // are cut, shifted, or rewritten when another column begins.
    segment.endMs = displayEnd(segment.startMs!, segment.endMs, undefined);
    const next = model.segments[index + 1]?.startMs;
    if (next !== undefined) segment.endMs = Math.min(segment.endMs, next);
    model.durationMs = Math.max(model.durationMs, segment.endMs);
  }
  if (untimed) model.segments.push(untimed);
  for (const kind of timelineTrackKinds)
    model.tracks[kind].sort((a, b) => compareTimes(a.startMs, b.startMs));
  model.chapters = chapters.sort((a, b) => compareTimes(a.startMs, b.startMs)).map(({ card }) => card);
  return model;
}

function tickStep(minimum: number) {
  const power = 10 ** Math.floor(Math.log10(minimum));
  const multiple = [1, 2, 5, 10].find((value) => value * power >= minimum) ?? 10;
  const step = multiple * power;
  return Number.isFinite(step) && step > 0 ? step : Number.MAX_VALUE;
}

export function timelineProjection(
  model: TimelineModel,
  mode: TimelineMode,
  pixelsPerSecond = DEFAULT_PPS,
): TimelineProjection {
  if (!model.segments.length) return { columns: [], width: FRAGMENT_WIDTH, ticks: [] };
  if (mode !== "time") {
    const columns = model.segments.map((segment, index) => ({ segment, left: index * FRAGMENT_WIDTH, width: FRAGMENT_WIDTH }));
    const stride = Math.max(1, Math.ceil(columns.length / MAX_TICKS));
    const ticks: TimelineProjection["ticks"] = [];
    for (let index = 0; index < columns.length; index += stride) {
      const column = columns[index]!;
      const timeMs = time(column.segment.startMs);
      if (timeMs !== undefined) ticks.push({ timeMs, left: column.left });
    }
    return { columns, width: columns.length * FRAGMENT_WIDTH, ticks };
  }
  const timed: { segment: TimelineSegment; start: number; end: number }[] = [];
  const untimed: TimelineSegment[] = [];
  let extent = time(model.durationMs) ?? 0;
  for (const segment of model.segments) {
    const start = time(segment.startMs);
    if (start === undefined) {
      untimed.push(segment);
      continue;
    }
    const end = Math.max(start, time(segment.endMs) ?? start);
    timed.push({ segment, start, end });
    extent = Math.max(extent, end);
  }
  // Reserve the untimed bucket, the final one-pixel minimum, and rounding slack.
  // Reducing ONE scale preserves all time ratios, including very large gaps.
  const available = Math.max(1, MAX_CSS_WIDTH - untimed.length * FRAGMENT_WIDTH - 2);
  const requestedScale = bounded(pixelsPerSecond, DEFAULT_PPS, 8, 240) / 1000;
  const scale = extent > 0 ? Math.min(requestedScale, available / extent) : requestedScale;
  let right = extent * scale;
  const columns: TimelineColumn[] = timed.map(({ segment, start, end }) => {
    const column = { segment, left: start * scale, width: Math.max(1, (end - start) * scale) };
    right = Math.max(right, column.left + column.width);
    return column;
  });
  if (untimed.length) right = Math.max(FRAGMENT_WIDTH, right);
  for (const segment of untimed) {
    columns.push({ segment, left: right, width: FRAGMENT_WIDTH });
    right += FRAGMENT_WIDTH;
  }
  const ticks: TimelineProjection["ticks"] = [];
  if (extent > 0 || timed.length) {
    const step = tickStep(Math.max(80 / scale, extent / (MAX_TICKS - 1)));
    const count = Math.min(MAX_TICKS, Math.floor(extent / step) + 1);
    for (let index = 0; index < count; index++) {
      const timeMs = index * step;
      if (Number.isFinite(timeMs)) ticks.push({ timeMs, left: timeMs * scale });
    }
  }
  return { columns, width: Math.max(FRAGMENT_WIDTH, right), ticks };
}

export function visibleTimelineColumns(
  projection: TimelineProjection,
  scrollLeft: number,
  viewportWidth: number,
  overscan = 1,
): TimelineColumn[] {
  if (!finite(viewportWidth) || viewportWidth <= 0) return [];
  const columns = projection.columns;
  const left = finite(scrollLeft) ? Math.max(0, scrollLeft) : 0;
  const right = Math.min(Number.MAX_VALUE, left + viewportWidth);
  const neighbors = finite(overscan) ? Math.min(columns.length, Math.max(0, Math.floor(overscan))) : 1;
  // Display intervals are disjoint before the one-pixel minimum, so both left
  // and right edges are monotone. Work is O(log n + returned columns), not O(n).
  const first = lowerBound(columns.length, (i) => columns[i]!.left + columns[i]!.width > left);
  const last = lowerBound(columns.length, (i) => columns[i]!.left >= right);
  return columns.slice(Math.max(0, first - neighbors), Math.min(columns.length, last + neighbors));
}
