import {
  memo,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Handle,
  NodeResizer,
  Position,
  useUpdateNodeInternals,
  type NodeProps,
} from "@xyflow/react";
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  GripHorizontal,
  GripVertical,
  Layers,
  Minus,
  PanelsTopLeft,
  Play,
  Plus,
  Sparkles,
  StickyNote,
  Subtitles,
  Unlink,
} from "lucide-react";
import * as m from "../../../paraglide/messages.js";
import { BoardBlockView } from "./BoardBlocks";
import { BoardActions } from "./context";
import { clockTime, type StudyCard } from "./materials";
import { isAiMaterial, itemHandleId } from "./relations";
import { TimelineActions, type TimelineCanvasNode } from "./timeline-context";
import { timelineEmptyLabel, timelineTrackLabel } from "./timeline-labels";
import { timelineProjection, visibleTimelineColumns } from "./timeline-model";
import {
  TIMELINE_LABEL_WIDTH,
  TIMELINE_TRACK_CHROME,
  type TimelineColumn,
  type TimelineItem,
  type TimelineMode,
  type TimelineModel,
  type TimelineProjection,
  type TimelineSegment,
  type TimelineTrackKind,
} from "./timeline-types";
import { captureCardWheel } from "./wheel";
import "./timeline.css";

const trackIcons = {
  frames: Clapperboard,
  subtitles: Subtitles,
  words: BookOpen,
  notes: StickyNote,
  ai: Sparkles,
};

function nearestColumn(projection: TimelineProjection, timeMs: number) {
  let nearest: TimelineColumn | undefined;
  let distance = Infinity;
  for (const column of projection.columns) {
    const { startMs, endMs } = column.segment;
    if (startMs === undefined) continue;
    if (timeMs >= startMs && timeMs < (endMs ?? startMs)) return column;
    const next = timeMs < startMs ? startMs - timeMs : timeMs - (endMs ?? startMs);
    if (next < distance) {
      distance = next;
      nearest = column;
    }
  }
  return nearest;
}

/** Ephemeral playback input only; this never creates a material or a player. */
function segmentReplayCard(
  model: TimelineModel,
  segment: TimelineSegment,
  timeMs = segment.startMs,
): StudyCard | undefined {
  if (timeMs === undefined) return undefined;
  const cue = segment.cueIds
    .map((id) => model.items.get(id)?.card)
    .find((card) => card !== undefined);
  return {
    ...(cue ?? {
      id: `timeline-replay:${segment.id}`,
      kind: "timestamp" as const,
      text: m.wb_source_hint(),
    }),
    startMs: timeMs,
    endMs: segment.endMs !== undefined && segment.endMs > timeMs ? segment.endMs : undefined,
    sourceUrl: cue?.sourceUrl || model.sourceUrl,
  };
}

/** Offset metrics are unscaled; only this local scroll box is ever moved. */
function revealVertically(scroller: HTMLElement, top: number, height: number, inset = 0) {
  const available = Math.max(1, scroller.clientHeight - inset);
  let next = scroller.scrollTop;
  if (top < next + inset || height > available) next = top - inset;
  else if (top + height > next + scroller.clientHeight) next = top + height - scroller.clientHeight;
  next = Math.max(0, Math.min(Math.max(0, scroller.scrollHeight - scroller.clientHeight), next));
  if (next !== scroller.scrollTop) scroller.scrollTop = next;
}

/** One observer and one pending animation frame for the entire shared scroller. */
function useTimelineScroll(nodeId: string, initialWidth: number) {
  const ref = useRef<HTMLDivElement>(null);
  const frame = useRef<number | null>(null);
  const updateNodeInternals = useUpdateNodeInternals();
  const [viewport, setViewport] = useState(() => ({
    left: 0,
    width: Math.max(0, initialWidth - TIMELINE_LABEL_WIDTH),
    height: 0,
  }));
  const geometry = useRef(viewport);
  const refresh = useCallback(() => {
    if (frame.current !== null || !ref.current) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      const element = ref.current;
      if (!element) return;
      const next = {
        left: element.scrollLeft,
        width: Math.max(0, element.clientWidth - TIMELINE_LABEL_WIDTH),
        height: element.clientHeight,
      };
      const previous = geometry.current;
      if (
        previous.left !== next.left ||
        previous.width !== next.width ||
        previous.height !== next.height
      ) {
        geometry.current = next;
        setViewport(next);
      }
      // Also runs for vertical and nested cell scrolling, without a state update.
      updateNodeInternals(nodeId);
    });
  }, [nodeId, updateNodeInternals]);

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(refresh);
    observer?.observe(element);
    if (!observer) window.addEventListener("resize", refresh);
    refresh();
    return () => {
      observer?.disconnect();
      if (!observer) window.removeEventListener("resize", refresh);
      if (frame.current !== null) cancelAnimationFrame(frame.current);
      frame.current = null;
    };
  }, [refresh]);

  return { ref, viewport, refresh };
}

function TimelineMaterial({
  item,
  selected,
  sourceUrl,
  isConnectable,
}: {
  item: TimelineItem;
  selected: boolean;
  sourceUrl: string;
  isConnectable: boolean;
}) {
  const board = useContext(BoardActions)!;
  const actions = useContext(TimelineActions)!;
  const ai = isAiMaterial(item.card, item.placement);
  // Deliberately read these on render: the node's data.links refreshes citations.
  const sources = ai ? actions.sources(item.id) : [];
  const choices = ai ? actions.choices(item.id) : [];
  const blocks = item.composition.blocks.filter(
    (block) =>
      !(
        item.track !== "notes" &&
        !item.placement.composition &&
        block.type === "note" &&
        !block.text.trim() &&
        !block.detail?.trim() &&
        !block.url &&
        block.startMs === undefined
      ),
  );
  const withSource = (card: StudyCard): StudyCard => ({
    ...card,
    sourceUrl: card.sourceUrl || sourceUrl,
  });
  const replay = (card: StudyCard) => {
    const target = withSource(card);
    if (target.startMs !== undefined) actions.focus(target.startMs);
    board.replay(target);
  };
  const timedCard =
    item.startMs === undefined
      ? undefined
      : withSource({ ...item.card, startMs: item.startMs, endMs: item.endMs });
  const select = () => {
    if (!selected) actions.select(item.id);
  };
  const associationIn = `${m.tl_association_type()} · ${m.wb_connect_here()}`;
  const associationOut = `${m.tl_association_type()} · ${m.wb_connect_from()}`;
  const referenceIn = `${m.tl_reference_type()} · ${m.wb_connect_here()}`;
  const referenceOut = `${m.tl_reference_type()} · ${m.wb_connect_from()}`;

  return (
    <article
      className={`wb-tl-item nodrag nopan wb-tone-${item.composition.tone}`}
      data-timeline-item={item.id}
      data-selected={selected || undefined}
      aria-label={item.composition.label || item.card.text || timelineTrackLabel(item.track)}
      tabIndex={0}
      onClickCapture={select}
      onFocusCapture={select}
      onKeyDown={(event) => {
        if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) {
          event.preventDefault();
          select();
        }
      }}
    >
      <Handle
        id={itemHandleId(item.id, "in")}
        type="target"
        position={Position.Left}
        className="wb-tl-handle wb-tl-association-in"
        isConnectable={isConnectable}
        title={`${associationIn} · ${m.tl_association_hint()}`}
        aria-label={associationIn}
      />
      <Handle
        id={itemHandleId(item.id, "out")}
        type="source"
        position={Position.Right}
        className="wb-tl-handle wb-tl-association-out"
        isConnectable={isConnectable}
        title={`${associationOut} · ${m.tl_association_hint()}`}
        aria-label={associationOut}
      />
      <Handle
        id={itemHandleId(item.id, "ai-out")}
        type="source"
        position={Position.Bottom}
        className="wb-tl-handle wb-tl-reference-out"
        isConnectable={isConnectable}
        title={`${referenceOut} · ${m.tl_reference_hint()}`}
        aria-label={referenceOut}
      />
      {ai && (
        <Handle
          id={itemHandleId(item.id, "ai-in")}
          type="target"
          position={Position.Bottom}
          className="wb-tl-handle wb-tl-reference-in"
          isConnectable={isConnectable}
          title={`${referenceIn} · ${m.tl_reference_hint()}`}
          aria-label={referenceIn}
        />
      )}
      <header className="wb-tl-item-head">
        {item.startMs === undefined ? (
          <span className="wb-tl-item-time">{m.tl_untimed()}</span>
        ) : (
          <button
            type="button"
            className="wb-tl-item-time nodrag nopan"
            title={`${m.tl_focus()} · ${clockTime(item.startMs)}`}
            aria-label={`${m.tl_focus()} · ${clockTime(item.startMs)}`}
            onClick={() => actions.focus(item.startMs!)}
          >
            {clockTime(item.startMs)}
          </button>
        )}
        <div className="wb-tl-item-tools">
          <button
            type="button"
            className="wb-tl-icon nodrag nopan"
            title={m.tl_edit_item()}
            aria-label={m.tl_edit_item()}
            onClick={() => board.compose(item.id)}
          >
            <PanelsTopLeft size={13} />
          </button>
          <button
            type="button"
            className="wb-tl-icon nodrag nopan"
            title={m.tl_reference_item()}
            aria-label={m.tl_reference_item()}
            onClick={() => actions.reference(item.id)}
          >
            <Sparkles size={13} />
          </button>
          {timedCard && (
            <button
              type="button"
              className="wb-tl-icon nodrag nopan"
              title={m.wb_play_at({ time: clockTime(item.startMs!) })}
              aria-label={m.wb_play_at({ time: clockTime(item.startMs!) })}
              disabled={!board.canReplay(timedCard)}
              onClick={() => replay(timedCard)}
            >
              <Play size={12} />
            </button>
          )}
        </div>
      </header>
      <div className="wb-tl-composition">
        {blocks.map((block) => (
          <BoardBlockView
            key={block.id}
            block={block}
            card={item.card}
            placement={item.placement}
            demo={board.demo}
            sources={sources}
            choices={choices}
            canReplay={(card) => board.canReplay(withSource(card))}
            replay={replay}
            connect={(source) => board.connect(source, item.id, "ai-reference")}
            onChange={(patch) => board.editBlock(item.id, block.id, patch)}
          />
        ))}
        {item.track === "subtitles" && !blocks.some((block) => block.type === "translation" && block.text.trim()) && (
          <p className="wb-tl-no-translation">{m.tl_no_translation()}</p>
        )}
        {!blocks.length && (
          <button
            type="button"
            className="wb-tl-add nodrag nopan"
            onClick={() => board.compose(item.id)}
          >
            <PanelsTopLeft size={14} />
            {m.tl_edit_item()}
          </button>
        )}
      </div>
    </article>
  );
}

export const BoardTimeline = memo(function BoardTimeline({
  id,
  data,
  selected,
  isConnectable,
  width,
}: NodeProps<TimelineCanvasNode>) {
  const actions = useContext(TimelineActions)!;
  const board = useContext(BoardActions)!;
  const { view, state, model } = data;
  const { ref: scrollRef, viewport, refresh } = useTimelineScroll(id, width ?? view.size.width);
  const projection = useMemo(
    () => timelineProjection(model, view.mode, view.pixelsPerSecond),
    [model, view.mode, view.pixelsPerSecond],
  );
  const columns = useMemo(
    () => visibleTimelineColumns(projection, viewport.left, viewport.width, 1),
    [projection, viewport.left, viewport.width],
  );
  const itemsByTrack = useMemo(() => {
    const result = new Map<TimelineTrackKind, Map<string, TimelineItem[]>>();
    for (const kind of view.tracks) {
      const segments = new Map<string, TimelineItem[]>();
      for (const item of model.tracks[kind]) {
        const items = segments.get(item.segmentId);
        if (items) items.push(item);
        else segments.set(item.segmentId, [item]);
      }
      result.set(kind, segments);
    }
    return result;
  }, [model, view.tracks]);
  const visibleIds = useMemo(() => {
    const ids = new Set<string>();
    for (const kind of view.tracks) {
      if (state.tracks[kind].collapsed) continue;
      for (const column of columns) {
        for (const item of itemsByTrack.get(kind)?.get(column.segment.id) ?? []) ids.add(item.id);
      }
    }
    return [...ids].sort();
  }, [columns, itemsByTrack, state.tracks, view.tracks]);
  const membership = JSON.stringify(visibleIds);
  const reportVisible = useRef(actions.visibleItems);
  const reportedMembership = useRef<string | null>(null);
  useLayoutEffect(() => {
    reportVisible.current = actions.visibleItems;
  }, [actions.visibleItems]);
  useEffect(() => {
    reportedMembership.current = null;
    return () => {
      reportVisible.current(view.id, []);
      reportedMembership.current = null;
    };
  }, [view.id]);
  useEffect(() => {
    if (reportedMembership.current === membership) return;
    reportedMembership.current = membership;
    reportVisible.current(view.id, visibleIds);
  }, [view.id, membership, visibleIds]);
  useLayoutEffect(() => {
    refresh();
  }, [refresh, columns, model, state.tracks, data.links, data.selectedItemId]);

  const focusMs = state.focusMs;
  const focusedColumn = useMemo(
    () => (focusMs === undefined ? undefined : nearestColumn(projection, focusMs)),
    [projection, focusMs],
  );
  const lastFocus = useRef<{
    id: string;
    timeMs: number | undefined;
    mode: TimelineMode;
    scale: number;
    projection: TimelineProjection;
  } | null>(null);
  useLayoutEffect(() => {
    const element = scrollRef.current;
    if (!element || element.clientWidth <= TIMELINE_LABEL_WIDTH) return;
    const previous = lastFocus.current;
    const next = {
      id: view.id,
      timeMs: focusMs,
      mode: view.mode,
      scale: view.pixelsPerSecond,
      projection,
    };
    const sameIntent = previous && previous.id === next.id &&
      previous.timeMs === next.timeMs && previous.mode === next.mode && previous.scale === next.scale;
    if (sameIntent) {
      lastFocus.current = next;
      return;
    }
    // With no selected time, a scale change preserves the first visible fragment.
    const previousColumn = previous?.projection.columns.find(
      (column) => column.left + column.width > viewport.left,
    );
    const column = focusedColumn ??
      projection.columns.find((candidate) => candidate.segment.id === previousColumn?.segment.id) ??
      projection.columns[0];
    if (!column) return;
    lastFocus.current = next;
    const available = element.clientWidth - TIMELINE_LABEL_WIDTH;
    const startMs = column.segment.startMs;
    const duration = Math.max(1, (column.segment.endMs ?? startMs ?? 0) - (startMs ?? 0));
    const point = column.left + (
      view.mode === "time" && focusMs !== undefined && startMs !== undefined
        ? Math.max(0, Math.min(1, (focusMs - startMs) / duration)) * column.width
        : 0
    );
    const right = column.width <= available ? column.left + column.width : point;
    if (
      !previous || previous.mode !== view.mode || previous.scale !== view.pixelsPerSecond ||
      point < element.scrollLeft || right > element.scrollLeft + available
    ) {
      const target = column.width <= available ? column.left - 16 : point - available * 0.2;
      element.scrollLeft = Math.max(0, Math.min(Math.max(0, projection.width - available), target));
    }
    refresh();
  }, [focusMs, focusedColumn, projection, refresh, scrollRef, view.id, view.mode, view.pixelsPerSecond, viewport.left, viewport.width]);

  const revealedSelection = useRef<string | null>(null);
  useLayoutEffect(() => {
    const item = data.selectedItemId ? model.items.get(data.selectedItemId) : undefined;
    if (!item || !view.tracks.includes(item.track)) {
      revealedSelection.current = null;
      return;
    }
    const collapsed = state.tracks[item.track].collapsed;
    const intent = JSON.stringify([view.id, item.id, item.track, item.segmentId, collapsed]);
    if (revealedSelection.current === intent) return;
    const element = scrollRef.current;
    if (!element || !element.clientHeight) return;
    const row = element.querySelector<HTMLElement>(`[data-timeline-track="${item.track}"]`)?.parentElement;
    if (!row) return;
    const ruler = element.querySelector<HTMLElement>(".wb-tl-ruler");
    const inset = view.tracks[0] === "frames" && item.track === "frames" ? 0 : ruler?.offsetHeight ?? 0;
    revealVertically(element, row.offsetTop, row.offsetHeight, inset);

    const column = projection.columns.find((candidate) => candidate.segment.id === item.segmentId);
    const available = element.clientWidth - TIMELINE_LABEL_WIDTH;
    if (column && available > 0) {
      const left = element.scrollLeft;
      const right = left + available;
      const intersects = column.left + column.width > left && column.left < right;
      if (!intersects || (column.width <= available && (column.left < left || column.left + column.width > right))) {
        element.scrollLeft = Math.max(0, Math.min(Math.max(0, projection.width - available), column.left - 8));
      }
    }
    const material = Array.from(element.querySelectorAll<HTMLElement>("[data-timeline-item]"))
      .find((candidate) => candidate.dataset.timelineItem === item.id);
    const cell = material?.closest<HTMLElement>(".wb-tl-cell");
    if (material && cell) revealVertically(cell, material.offsetTop, material.offsetHeight);
    // A newly selected off-window item is revealed after the window mounts it.
    // Respect collapsed tracks; reveal their label without a hidden layout write.
    if (material || collapsed) revealedSelection.current = intent;
    refresh();
  }, [data.selectedItemId, model, view.id, view.tracks, state.tracks, projection, columns, scrollRef, refresh, viewport.width, viewport.height]);

  const timedSegments = useMemo(
    () => model.segments
      .filter((segment): segment is TimelineSegment & { startMs: number } => segment.startMs !== undefined)
      .sort((a, b) => a.startMs - b.startMs),
    [model.segments],
  );
  const focusIndex = focusedColumn
    ? timedSegments.findIndex((segment) => segment.id === focusedColumn.segment.id)
    : -1;
  const previousSegment = focusIndex > 0 ? timedSegments[focusIndex - 1] : undefined;
  const nextSegment = timedSegments[focusIndex + 1];
  const chapters = useMemo(
    () => model.chapters
      .filter((chapter): chapter is StudyCard & { startMs: number } => chapter.startMs !== undefined)
      .sort((a, b) => a.startMs - b.startMs),
    [model.chapters],
  );
  const chapter = focusMs === undefined
    ? undefined
    : chapters.filter((candidate) => candidate.startMs <= focusMs).at(-1);
  const focusedReplay = focusedColumn && focusMs !== undefined
    ? segmentReplayCard(model, focusedColumn.segment, focusMs)
    : undefined;
  const replay = (card: StudyCard) => {
    if (card.startMs !== undefined) actions.focus(card.startMs);
    board.replay(card);
  };
  const title = view.title || (view.detached ? timelineTrackLabel(view.detached) : m.tl_title());
  const ticks = useMemo(
    () => projection.ticks.filter((tick) => tick.left >= viewport.left - 80 && tick.left <= viewport.left + viewport.width + 80),
    [projection.ticks, viewport.left, viewport.width],
  );
  const framesFirst = view.tracks[0] === "frames";

  const renderTrack = (kind: TimelineTrackKind, index: number) => {
    const Icon = trackIcons[kind];
    const label = timelineTrackLabel(kind);
    const collapsed = state.tracks[kind].collapsed;
    return (
      <div
        key={kind}
        className={`wb-tl-row wb-tl-track-row wb-tl-track-${kind}`}
        data-collapsed={collapsed || undefined}
        style={{ height: collapsed ? 38 : Math.max(0, state.tracks[kind].size.height - TIMELINE_TRACK_CHROME) }}
      >
        <header className="wb-tl-track-label" data-timeline-track={kind}>
          <div className="wb-tl-track-title">
            <Icon size={13} aria-hidden="true" />
            <strong title={label}>{label}</strong>
            <span>{model.tracks[kind].length}</span>
          </div>
          <div className="wb-tl-track-tools nodrag nopan">
            <button
              type="button"
              draggable
              className="wb-tl-icon wb-tl-grip nodrag nopan"
              aria-label={`${label} · ${m.tl_drop_track()}`}
              title={m.tl_drop_track()}
              onDragStart={(event) => actions.drag(event, kind)}
              onDragEnd={actions.dragEnd}
            >
              <GripVertical size={13} />
            </button>
            <button
              type="button"
              className="wb-tl-icon nodrag nopan"
              aria-label={`${collapsed ? m.tl_expand() : m.tl_collapse()} · ${label}`}
              title={collapsed ? m.tl_expand() : m.tl_collapse()}
              aria-expanded={!collapsed}
              aria-controls={`${id}:${kind}:lane`}
              onClick={() => actions.collapse(kind)}
            >
              {collapsed ? <ChevronDown size={13} /> : <Minus size={13} />}
            </button>
            {!view.detached && (
              <>
                <button
                  type="button"
                  className="wb-tl-icon nodrag nopan"
                  aria-label={`${m.tl_move_up()} · ${label}`}
                  title={m.tl_move_up()}
                  disabled={index === 0}
                  onClick={() => actions.reorder(view.id, kind, -1)}
                >
                  <ArrowUp size={12} />
                </button>
                <button
                  type="button"
                  className="wb-tl-icon nodrag nopan"
                  aria-label={`${m.tl_move_down()} · ${label}`}
                  title={m.tl_move_down()}
                  disabled={index === view.tracks.length - 1}
                  onClick={() => actions.reorder(view.id, kind, 1)}
                >
                  <ArrowDown size={12} />
                </button>
                <button
                  type="button"
                  className="wb-tl-icon nodrag nopan"
                  aria-label={m.tl_detach_named({ name: label })}
                  title={m.tl_detach_named({ name: label })}
                  onClick={() => actions.detach(kind)}
                >
                  <Unlink size={12} />
                </button>
              </>
            )}
          </div>
        </header>
        <div className="wb-tl-lane" id={`${id}:${kind}:lane`} style={{ width: projection.width }}>
          {!projection.columns.length && !collapsed && (
            <div className="wb-tl-cell" style={{ left: 0, width: projection.width }}>
              <div className="wb-tl-cell-content">
                <div className="wb-tl-empty">
                  <Icon size={17} aria-hidden="true" />
                  <span>{timelineEmptyLabel(kind)}</span>
                </div>
                {kind !== "subtitles" && (
                  <button
                    type="button"
                    className="wb-tl-add nodrag nopan"
                    aria-label={m.tl_add_item({ name: label })}
                    onClick={() => actions.create(kind)}
                  >
                    <Plus size={12} />
                    <span>{m.tl_add_item({ name: label })}</span>
                  </button>
                )}
              </div>
            </div>
          )}
          {columns.map((column) => {
            const items = itemsByTrack.get(kind)?.get(column.segment.id) ?? [];
            return (
              <div
                key={column.segment.id}
                className={`wb-tl-cell${column.width < 104 ? " wb-tl-compact" : ""}`}
                data-timeline-segment={column.segment.id}
                data-focused={focusedColumn?.segment.id === column.segment.id || undefined}
                style={{ left: column.left, width: column.width }}
              >
                {collapsed ? (
                  <span className="wb-tl-collapsed-count">{items.length || ""}</span>
                ) : (
                  <div className="wb-tl-cell-content">
                    {items.length ? items.map((item) => (
                      <TimelineMaterial
                        key={item.id}
                        item={item}
                        selected={data.selectedItemId === item.id}
                        sourceUrl={model.sourceUrl}
                        isConnectable={isConnectable}
                      />
                    )) : (
                      <div className="wb-tl-empty" title={timelineEmptyLabel(kind)}>
                        <Icon size={17} aria-hidden="true" />
                        <span>{timelineEmptyLabel(kind)}</span>
                      </div>
                    )}
                    {kind !== "subtitles" && (
                      <button
                        type="button"
                        className="wb-tl-add nodrag nopan"
                        aria-label={m.tl_add_item({ name: label })}
                        title={m.tl_add_item({ name: label })}
                        onClick={() => actions.create(kind, column.segment.startMs)}
                      >
                        <Plus size={12} />
                        <span>{m.tl_add_item({ name: label })}</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const ruler = (
    <div className="wb-tl-row wb-tl-ruler">
      <div className="wb-tl-ruler-label">{view.mode === "fragments" ? m.tl_fragments() : m.tl_time()}</div>
      <div className="wb-tl-lane" style={{ width: projection.width }}>
        {!projection.columns.length && <span className="wb-tl-stamp">{m.tl_untimed()}</span>}
        {columns.map((column) => {
          const { segment } = column;
          const card = segmentReplayCard(model, segment);
          return (
            <div
              key={segment.id}
              className="wb-tl-ruler-cell"
              data-focused={focusedColumn?.segment.id === segment.id || undefined}
              style={{ left: column.left, width: column.width }}
            >
              {segment.startMs === undefined ? (
                <span className="wb-tl-stamp">{m.tl_untimed()}</span>
              ) : view.mode === "fragments" && (
                <>
                  <button
                    type="button"
                    className="wb-tl-stamp nodrag nopan"
                    aria-label={`${m.tl_focus()} · ${clockTime(segment.startMs)}`}
                    aria-pressed={focusedColumn?.segment.id === segment.id}
                    onClick={() => actions.focus(segment.startMs!)}
                  >
                    {clockTime(segment.startMs)}
                    {segment.endMs !== undefined && <span>– {clockTime(segment.endMs)}</span>}
                  </button>
                  {card && (
                    <button
                      type="button"
                      className="wb-tl-icon nodrag nopan"
                      aria-label={m.wb_play_at({ time: clockTime(segment.startMs) })}
                      title={m.wb_play_at({ time: clockTime(segment.startMs) })}
                      disabled={!board.canReplay(card)}
                      onClick={() => replay(card)}
                    >
                      <Play size={11} />
                    </button>
                  )}
                </>
              )}
            </div>
          );
        })}
        {view.mode === "time" && ticks.map((tick) => (
          <button
            key={tick.timeMs}
            type="button"
            className="wb-tl-tick nodrag nopan"
            style={{ left: tick.left }}
            aria-label={`${m.tl_focus()} · ${clockTime(tick.timeMs)}`}
            onClick={() => actions.focus(tick.timeMs)}
          >
            {clockTime(tick.timeMs)}
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <section
      className={`wb-timeline${view.detached ? " wb-timeline-detached" : ""}`}
      data-timeline-view={view.id}
      data-timeline-group={view.detached ? undefined : view.id}
      aria-label={title}
    >
      <NodeResizer
        isVisible={!!selected}
        minWidth={view.detached ? 320 : 420}
        minHeight={view.detached ? 120 : 180}
        maxWidth={2400}
        maxHeight={view.detached ? 1200 : 2400}
        keepAspectRatio={false}
        handleClassName="wb-tl-resize-handle"
        lineClassName="wb-tl-resize-edge"
        onResizeEnd={(_event, size) => actions.resize(view.id, { width: size.width, height: size.height })}
      />
      <div className="wb-tl-surface" onWheelCapture={captureCardWheel}>
        <header
          className="wb-timeline-head"
          data-track-dropzone={view.detached ? undefined : view.id}
          title={view.detached ? undefined : m.tl_drop_track()}
        >
          <div className="wb-tl-heading">
            <GripHorizontal size={15} aria-hidden="true" />
            <strong title={title}>{title}</strong>
            <span>{view.detached ? m.tl_independent() : m.tl_group_count({ count: view.tracks.length })}</span>
          </div>
          <div className="wb-tl-controls nodrag nopan">
            <div className="wb-tl-modes" role="group" aria-label={m.tl_layout()}>
              <button
                type="button"
                className="nodrag nopan"
                aria-pressed={view.mode === "fragments"}
                onClick={() => actions.mode(view.id, "fragments")}
              >
                {m.tl_fragments()}
              </button>
              <button
                type="button"
                className="nodrag nopan"
                aria-pressed={view.mode === "time"}
                onClick={() => actions.mode(view.id, "time")}
              >
                {m.tl_time()}
              </button>
            </div>
            {view.mode === "time" && (
              <select
                className="wb-tl-density nodrag nopan"
                aria-label={m.tl_density()}
                title={m.tl_density()}
                value={view.pixelsPerSecond}
                onChange={(event) => actions.scale(view.id, Number(event.target.value))}
              >
                {[24, 48, 96, 192].map((density) => <option key={density} value={density}>{density} px/s</option>)}
              </select>
            )}
            <button
              type="button"
              className="wb-tl-icon nodrag nopan"
              aria-label={m.tl_combine()}
              title={m.tl_combine()}
              onClick={() => actions.group(view.tracks)}
            >
              <Layers size={15} />
            </button>
          </div>
        </header>
        <nav className="wb-tl-nav nodrag nopan" aria-label={m.tl_fragments()}>
          <button
            type="button"
            className="wb-tl-icon nodrag nopan"
            aria-label={m.tl_previous()}
            title={m.tl_previous()}
            disabled={!previousSegment}
            onClick={() => previousSegment && actions.focus(previousSegment.startMs)}
          >
            <ChevronLeft size={15} />
          </button>
          <button
            type="button"
            className="wb-tl-icon nodrag nopan"
            aria-label={m.tl_next()}
            title={m.tl_next()}
            disabled={!nextSegment}
            onClick={() => nextSegment && actions.focus(nextSegment.startMs)}
          >
            <ChevronRight size={15} />
          </button>
          <span className="wb-tl-focus" title={m.tl_focus()}>
            {m.tl_focus()} <output>{focusMs === undefined || !focusedColumn ? "—" : clockTime(focusMs)}</output>
          </span>
          <button
            type="button"
            className="wb-tl-icon nodrag nopan"
            aria-label={focusMs === undefined ? m.tl_focus() : m.wb_play_at({ time: clockTime(focusMs) })}
            title={focusMs === undefined ? m.tl_focus() : m.wb_play_at({ time: clockTime(focusMs) })}
            disabled={!focusedReplay || !board.canReplay(focusedReplay)}
            onClick={() => focusedReplay && replay(focusedReplay)}
          >
            <Play size={12} />
          </button>
          <select
            className="wb-tl-chapters nodrag nopan"
            aria-label={m.tl_chapters()}
            value={chapter?.id ?? ""}
            disabled={!chapters.length}
            onChange={(event) => {
              const target = chapters.find((candidate) => candidate.id === event.target.value);
              if (target) actions.focus(target.startMs);
            }}
          >
            <option value="">{m.tl_chapters()}</option>
            {chapters.map((entry) => <option key={entry.id} value={entry.id}>{clockTime(entry.startMs)} · {entry.text}</option>)}
          </select>
        </nav>
        <div
          ref={scrollRef}
          className="wb-tl-scroll nodrag nopan"
          tabIndex={0}
          aria-label={m.tl_scroll_hint()}
          onScrollCapture={refresh}
          onLoadCapture={refresh}
          onErrorCapture={refresh}
          onInputCapture={refresh}
          onClickCapture={refresh}
          onDoubleClick={(event) => event.stopPropagation()}
        >
          <div className="wb-tl-grid" style={{ width: TIMELINE_LABEL_WIDTH + projection.width }}>
            {framesFirst && renderTrack("frames", 0)}
            {ruler}
            {view.tracks.map((kind, index) => framesFirst && index === 0 ? null : renderTrack(kind, index))}
          </div>
        </div>
        <footer className="wb-tl-footer nodrag nopan">
          <span className="wb-tl-scroll-hint" title={m.tl_scroll_hint()}>
            {model.segments.some((segment) => segment.cueIds.length) ? m.tl_scroll_hint() : m.tl_no_cues()}
          </span>
          <span className="wb-tl-legend" title={m.tl_association_hint()}><i />{m.tl_association_type()}</span>
          <span className="wb-tl-legend wb-tl-legend-ai" title={m.tl_reference_hint()}><i />{m.tl_reference_type()}</span>
        </footer>
      </div>
    </section>
  );
});
