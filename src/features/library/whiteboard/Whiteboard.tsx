import {
  Background,
  Controls,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  SelectionMode,
  useEdgesState,
  useNodesState,
  useReactFlow,
  useViewport,
  type Edge,
  type Connection,
} from "@xyflow/react";
import { useHydrated } from "@tanstack/react-router";
import {
  Archive,
  ArrowLeft,
  BookOpen,
  Captions,
  Clapperboard,
  Check,
  ExternalLink,
  Hand,
  Layers2,
  MousePointer2,
  PanelsTopLeft,
  Play,
  Plus,
  Sparkles,
  StickyNote,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type ReactNode,
} from "react";
import * as m from "../../../paraglide/messages.js";
import {
  sessionRevision,
  useSessionToken,
  useVerifiedUserId,
} from "../../auth/session";
import { createAiId } from "../ai/history";
import { previewCards, previewMedia } from "../preview/lesson";
import {
  memoryBoardDocument,
  memoryMaterials,
  memoryMedia,
} from "../preview/memory";
import { TIMELINE_DEMO_ID, timelineDemoDocument, timelineDemoMaterials } from "../preview/timeline";
import { createReaderMediaIndex } from "../reader/media";
import { officialVideoEmbed } from "../reader/official-video";
import type { OfficialReplay } from "../reader/ReaderOfficialVideo";
import type { LibraryArticle } from "../types";
import { BoardCard, kindLabel } from "./BoardCard";
import { BoardActions, type StudyNode } from "./context";
import { BoardDrawer, type DrawerTab } from "./BoardDrawer";
import { BoardFrames } from "./BoardFrames";
import {
  BoardLibrary,
  type LibraryDrag,
  type LibraryTab,
} from "./BoardLibrary";
import { BoardVideo } from "./BoardVideo";
import { BoardTimeline } from "./BoardTimeline";
import { BoardTracksPanel } from "./BoardTracksPanel";
import { isStudyNode, isTimelineNode, type CanvasNode } from "./canvas-types";
import { TimelineActions, timelineViews } from "./timeline-context";
import { materialCanvasOwner, materialEdges, timelineFlowNodes } from "./timeline-canvas";
import { timelineSubtitleCards } from "./timeline-materials";
import { assignTimelineItem, buildTimelineModel, createTimelineState, patchTimelineView } from "./timeline-model";
import { timelineTrackKinds, type TimelineState, type TimelineTrackKind } from "./timeline-types";
import { useTimelineWorkspace, timelineDragType } from "./useTimelineWorkspace";
import { connectionKind, isAiMaterial, materialEndpoint, type BoardLinkKind } from "./relations";
import {
  cardWithComposition,
  compositionForCard,
  compositionText,
  createBlock,
  createComposition,
  updateBlock,
  type BlockType,
  type BoardBlock,
  type TemplateId,
} from "./blocks";
import { detachCardBlock, transferCardBlock } from "./composition-actions";
import {
  boardCards,
  boardStorageKey,
  connectCards,
  initialBoardDocument,
  hideCards,
  linkedCards,
  linkId,
  patchCard,
  placeCard,
  type BoardDocument,
  type Placement,
  type Point,
} from "./document";
import {
  CARD_WIDTH,
  VIDEO_OFFSET,
  cardSize,
  initialLayout,
  templateSize,
} from "./layout";
import { boardFrames, placeFrameGrid, FRAME_GAP, FRAME_SIZE } from "./frames";
import { collectMaterials, type StudyCard } from "./materials";
import { useBoardDocument } from "./useBoardDocument";
import "@xyflow/react/dist/style.css";
import "./whiteboard.css";

interface WhiteboardProps {
  article: LibraryArticle;
  onBack: () => void;
  preview?: boolean;
  previewPicker?: ReactNode;
}
const nodeTypes = { study: BoardCard, video: BoardVideo, timeline: BoardTimeline, "timeline-track": BoardTimeline };
const dragType = "application/x-lateron-study-card";
const componentDragType = "application/x-lateron-board-component";
const emptyPlacement: Placement = {};

export function Whiteboard(props: WhiteboardProps) {
  const hydrated = useHydrated();
  const owner = useVerifiedUserId();
  const token = useSessionToken();
  if (!hydrated) return <main aria-busy="true" aria-label={m.wb_title()} />;
  return (
    <ReactFlowProvider
      key={JSON.stringify([
        !!props.preview,
        sessionRevision(),
        props.article.entry.id,
      ])}
    >
      <BoardCanvas
        {...props}
        storageKey={boardStorageKey(props.article.entry.id, !!props.preview, owner, !!token)}
      />
    </ReactFlowProvider>
  );
}

function ZoomLabel() {
  const { zoom } = useViewport();
  return <span className="wb-zoom-label">{Math.round(zoom * 100)}%</span>;
}

function BoardCanvas({
  article,
  onBack,
  preview,
  previewPicker,
  storageKey,
}: WhiteboardProps & { storageKey: string | null }) {
  const stage = useRef<HTMLDivElement>(null);
  const dragging = useRef<StudyCard | null>(null);
  const componentDragging = useRef<LibraryDrag | null>(null);
  const trackDragging = useRef<TimelineTrackKind | null>(null);
  const flow = useReactFlow<CanvasNode, Edge>();
  const timelineDemo = !!preview && article.entry.id === TIMELINE_DEMO_ID;
  const memory = !!preview && article.entry.id === "memory-board-demo";
  const localMedia = preview
    ? memory
      ? memoryMedia
      : previewMedia
    : undefined;
  const media = useMemo(
    () =>
      createReaderMediaIndex(
        article.metadata,
        article.entry.canonicalUrl,
        article.entry.coverUrl,
      ),
    [article.metadata, article.entry.canonicalUrl, article.entry.coverUrl],
  );
  const material = useMemo(() => {
    if (memory) return memoryMaterials(article);
    if (timelineDemo) return timelineDemoMaterials(article);
    const result = collectMaterials(
      article,
      article.markdown,
      media,
      preview
        ? previewCards(
            String(article.metadata.platformId),
            article.entry.canonicalUrl,
          )
        : undefined,
    );
    if (preview && !result.initial.some((card) => card.kind === "video")) {
      result.initial.unshift({
        id: `video:${article.entry.id}`,
        kind: "video",
        text: article.entry.title,
        startMs: 0,
        durationMs: 28000,
        sourceUrl: result.sourceUrl,
      });
    }
    return result;
  }, [article, media, memory, preview, timelineDemo]);
  const seed = useMemo<BoardDocument>(() => {
    if (timelineDemo) return timelineDemoDocument(article);
    if (memory) return memoryBoardDocument(article);
    return initialBoardDocument(material.initial, !!preview);
  }, [article, memory, timelineDemo, preview, material.initial]);
  const { doc, update, saved } = useBoardDocument(storageKey, seed);
  const contentDoc = useMemo(
    () => ({ entries: doc.entries, links: doc.links }),
    [doc.entries, doc.links],
  );
  const positions = useMemo(
    () => initialLayout(material.initial),
    [material.initial],
  );
  const legacyCards = useMemo(
    () => boardCards(material.initial, doc),
    [material.initial, doc.entries],
  );
  const subtitles = useMemo(
    () => timelineSubtitleCards(material.baseCues, material.tracks, material.sourceUrl),
    [material.baseCues, material.tracks, material.sourceUrl],
  );
  const subtitleIds = useMemo(() => new Set(subtitles.map((card) => card.id)), [subtitles]);
  const cards = useMemo(
    () => boardCards([...material.initial, ...material.frames, ...subtitles], doc),
    [material.initial, material.frames, subtitles, doc.entries],
  );
  const [fallbackTimeline] = useState<TimelineState>(() => ({ ...createTimelineState(), enabled: false }));
  const timeline = doc.timeline ?? fallbackTimeline;
  const timelineEnabled = timeline.enabled && article.entry.kind === "video" && !!material.sourceUrl;
  const timelineModel = useMemo(() => buildTimelineModel({
    sourceUrl: material.sourceUrl, cards, placements: doc.entries, subtitleIds, state: timeline,
    durationMs: material.initial.find((card) => card.kind === "video")?.durationMs,
  }), [material.sourceUrl, material.initial, cards, doc.entries, subtitleIds, timeline.assignments]);
  const views = useMemo(() => timelineEnabled ? timelineViews(timeline) : [], [timelineEnabled, timeline]);
  const latest = useRef({ doc, cards, timelineModel, timeline, timelineEnabled });
  latest.current = { doc, cards, timelineModel, timeline, timelineEnabled };
  const [mountedItems, setMountedItems] = useState<Record<string, string[]>>({});
  const [managerSelection, setManagerSelection] = useState<TimelineTrackKind[]>([...timelineTrackKinds]);
  const frames = useMemo(
    () =>
      boardFrames(
        material.frames,
        cards.values(),
        contentDoc,
        material.sourceUrl,
      ),
    [material.frames, cards, contentDoc, material.sourceUrl],
  );
  const [nodes, setNodes, onNodesChange] = useNodesState<CanvasNode>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [drawer, setDrawer] = useState<DrawerTab | "frames" | "tracks" | null>(null);
  const [library, setLibrary] = useState<LibraryTab | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pan, setPan] = useState(false);
  const [replay, setReplay] = useState<OfficialReplay>();
  const [notice, setNotice] = useState<{
    text: string;
    revision: number;
  } | null>(null);
  const [initialView] = useState(() => {
    // Fit the reference layout once; saved views always take precedence.
    const zoom = timelineEnabled
      ? Math.max(0.2, Math.min(0.94, (window.innerWidth - 120) / 1410, (window.innerHeight - 130) / 850))
      : window.innerWidth < 700
        ? memory
          ? Math.max(0.2, Math.min(0.65, (window.innerWidth - 100) / 740))
          : 0.65
        : memory
          ? Math.max(
              0.2,
              Math.min(
                1,
                (window.innerWidth - 130) / 1510,
                (window.innerHeight - 150) / 904,
              ),
            )
          : 0.93;
    return (
      doc.viewport ?? {
        x:
          30 +
          (!timelineEnabled && !memory && material.initial[0]?.kind === "video"
            ? VIDEO_OFFSET * zoom
            : 0),
        y: 26,
        zoom,
      }
    );
  });
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 3200);
    return () => window.clearTimeout(timer);
  }, [notice]);
  const notify = useCallback(
    (text: string) => setNotice({ text, revision: Date.now() }),
    [],
  );
  const currentSource = replay?.sourceUrl ?? material.sourceUrl;
  const embedFor = useCallback(
    (url: string) =>
      media.officialPlayback && url === material.sourceUrl
        ? officialVideoEmbed(url, media.platformId)
        : undefined,
    [media, material.sourceUrl],
  );
  const canReplay = useCallback(
    (card: StudyCard) =>
      card.startMs !== undefined &&
      Number.isFinite(card.startMs) &&
      card.startMs >= 0 &&
      (localMedia
        ? !card.sourceUrl || card.sourceUrl === material.sourceUrl
        : !!embedFor(card.sourceUrl || material.sourceUrl)),
    [localMedia, embedFor, material.sourceUrl],
  );
  const play = useCallback(
    (card: StudyCard) => {
      if (!canReplay(card) || card.startMs === undefined) return;
      update((value) =>
        patchCard(value, `video:${article.entry.id}`, { hidden: false }),
      );
      setReplay((last) => ({
        startMs: card.startMs!,
        sourceUrl: card.sourceUrl || material.sourceUrl,
        revision: (last?.revision ?? 0) + 1,
      }));
    },
    [canReplay, material.sourceUrl, article.entry.id, update],
  );
  function preserveTrack(value: BoardDocument, next: BoardDocument, id: string) {
    const item = latest.current.timelineModel.items.get(id);
    return value.timeline?.enabled && item && value.timeline.assignments[id] === undefined
      ? { ...next, timeline: assignTimelineItem(next.timeline!, id, item.track) }
      : next;
  }
  const edit = useCallback((id: string, patch: Placement) =>
    update((value) => preserveTrack(value, patchCard(value, id, patch), id)), [update]);
  const editContentBlock = useCallback((id: string, blockId: string, patch: Partial<BoardBlock>) =>
    update((value) => {
      const card = latest.current.cards.get(id);
      if (!card || card.kind === "video") return value;
      const composition = compositionForCard(card, value.entries[id] ?? {});
      const block = composition.blocks.find((item) => item.id === blockId);
      return block ? preserveTrack(value, patchCard(value, id, {
        composition: updateBlock(composition, { ...block, ...patch }),
      }), id) : value;
    }), [update]);
  const compose = useCallback((id: string) => {
    setSelectedId(id);
    const current = latest.current;
    const owner = materialCanvasOwner(id, current.timelineModel, current.timeline, current.timelineEnabled);
    setNodes((old) => old.map((node) => ({ ...node, selected: node.id === owner })));
    setDrawer(null);
    setLibrary("compose");
  }, [setNodes]);
  const hide = useCallback((id: string) => {
    update((value) => hideCards(value, [id]));
    notify(m.wb_stowed());
  }, [update, notify]);
  const connect = useCallback((source: string, target: string, kind: BoardLinkKind = "association") => {
    const targetCard = latest.current.cards.get(target);
    if (!latest.current.cards.has(source) || !targetCard || source === target) return;
    if (kind === "ai-reference" && !isAiMaterial(targetCard, latest.current.doc.entries[target])) {
      notify(m.tl_reference_invalid());
      return;
    }
    update((value) => connectCards(value, source, target, kind));
  }, [update, notify]);
  const sourcesFor = useCallback((id: string) =>
    linkedCards(id, latest.current.cards, latest.current.doc), []);
  const choicesFor = useCallback((id: string) => {
    const current = latest.current;
    const existing = new Set(linkedCards(id, current.cards, current.doc).map((card) => card.id));
    return [...current.cards.values()]
      .filter((card) => card.id !== id && card.kind !== "video" && card.kind !== "chapter" &&
        !current.doc.entries[card.id]?.hidden && !existing.has(card.id))
      .map((card) => cardWithComposition({ ...card, note: current.doc.entries[card.id]?.note ?? card.note }, current.doc.entries[card.id]?.composition));
  }, []);
  const actions = useMemo(
    () => ({
      demo: !!preview,
      canReplay,
      replay: play,
      edit,
      editBlock: editContentBlock,
      compose,
      hide,
      connect,
    }),
    [preview, canReplay, play, edit, editContentBlock, compose, hide, connect],
  );
  const standalone = useMemo(() => new Set([...legacyCards.values()]
    .filter((card) => !doc.entries[card.id]?.hidden &&
      (!timelineEnabled || (!timelineModel.items.has(card.id) && card.kind !== "chapter")))
    .map((card) => card.id)), [legacyCards, doc.entries, timelineEnabled, timelineModel]);
  const visible = useMemo(() => new Set([
    ...standalone, ...(timelineEnabled ? timelineModel.items.keys() : []),
  ]), [standalone, timelineEnabled, timelineModel]);
  const playback = useMemo(
    () => ({ embed: embedFor(currentSource), replay, localMedia }),
    [embedFor, currentSource, replay, localMedia],
  );

  const timelineWorkspace = useTimelineWorkspace({
    timeline, model: timelineModel, sourceUrl: material.sourceUrl, update, flow,
    vacant: vacantPosition, select: setSelectedId, compose,
    openManager: (kinds) => { setManagerSelection(kinds); setLibrary(null); setDrawer("tracks"); },
    closePanels: () => { setLibrary(null); setDrawer(null); },
    notify, mounted: setMountedItems, dragging: trackDragging,
    sources: sourcesFor, choices: choicesFor,
  });
  useLayoutEffect(() => {
    setNodes((old) => {
      const previous = new Map(old.map((node) => [node.id, node]));
      const materialNodes = [...standalone].map((id) => {
        const card = cards.get(id)!;
        const placement = contentDoc.entries[id] ?? emptyPlacement;
        const candidate = previous.get(id);
        const existing = candidate && isStudyNode(candidate) ? candidate : undefined;
        const size = placement.size ?? cardSize(card);
        const position = ((existing?.dragging || existing?.resizing) &&
          existing.position) ||
          placement.position ||
          positions.get(id) || { x: 0, y: 0 };
        const width = existing?.resizing
          ? (existing.width ?? size.width)
          : size.width;
        const height = existing?.resizing
          ? (existing.height ?? size.height)
          : size.height;
        const videoPlayback = card.kind === "video" ? playback : undefined;
        if (
          existing &&
          existing.data.card === card &&
          existing.data.placement === placement &&
          existing.data.playback === videoPlayback &&
          existing.data.sources === undefined &&
          existing.width === width &&
          existing.height === height &&
          existing.position.x === position.x &&
          existing.position.y === position.y
        )
          return existing;
        const composition =
          card.kind !== "video"
            ? compositionForCard(card, placement)
            : undefined;
        const hasAi = composition?.blocks.some((block) => block.type === "ai");
        const sources = hasAi ? linkedCards(id, cards, contentDoc) : undefined;
        const choices = hasAi ? choicesFor(id) : undefined;
        return {
          ...existing,
          id,
          type: card.kind === "video" ? "video" : "study",
          dragHandle:
            card.kind === "video" ? ".wb-video-grip" : ".wb-card-head",
          ariaLabel:
            (composition?.label || kindLabel(card, !!hasAi)) +
            " " +
            (composition ? compositionText(composition) : card.text).slice(
              0,
              180,
            ),
          selected: existing?.selected ?? id === selectedId,
          position,
          width,
          height,
          style: { width, height },
          data: {
            card,
            placement,
            sources,
            choices,
            playback: videoPlayback,
          },
        } satisfies StudyNode;
      });
      return [...materialNodes, ...timelineFlowNodes(views, timeline, timelineModel, contentDoc.links, selectedId, previous)];
    });
  }, [cards, contentDoc, positions, standalone, playback, selectedId, setNodes, views, timeline, timelineModel, choicesFor]);

  useLayoutEffect(() => {
    setEdges((old) => {
      const selected = new Set(old.filter((edge) => edge.selected).map((edge) => edge.id));
      const chapters = timelineEnabled ? [] : material.initial.filter((card) => card.kind === "chapter" && standalone.has(card.id));
      const trunk: Edge[] = chapters.slice(1).map((chapter, i) => ({
        id: `trunk:${chapter.id}`, source: chapters[i]!.id, target: chapter.id,
        sourceHandle: "next", targetHandle: "prev", type: "straight", className: "wb-trunk",
        selectable: false, deletable: false, focusable: false,
      }));
      return [...trunk, ...materialEdges(contentDoc, timelineModel, timeline, timelineEnabled, standalone, mountedItems, selected, cards)];
    });
  }, [contentDoc, timelineModel, timeline, timelineEnabled, standalone, mountedItems, material.initial, setEdges, cards]);

  const savePositions = useCallback(
    (moved: CanvasNode[]) => {
      if (!moved.length) return;
      update((value) => {
        const entries = { ...value.entries };
        let state = value.timeline;
        for (const node of moved) {
          if (isTimelineNode(node)) {
            if (state) state = patchTimelineView(state, node.id, { position: node.position });
          } else entries[node.id] = { ...entries[node.id], position: node.position };
        }
        return { ...value, entries, ...(state ? { timeline: state } : {}) };
      });
    },
    [update],
  );
  useEffect(() => {
    function keyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        if (library) setLibrary(null);
        else if (drawer) setDrawer(null);
        return;
      }
      if (
        (event.key !== "Delete" && event.key !== "Backspace") ||
        event.isComposing ||
        (event.target instanceof Element &&
          event.target.closest("input,textarea,select,[contenteditable=true]"))
      )
        return;
      const ids = flow
        .getNodes()
        .filter((node) => isStudyNode(node) && node.selected)
        .map((node) => node.id);
      const lines = flow
        .getEdges()
        .filter((edge) => edge.selected && edge.deletable !== false);
      if (!ids.length && !lines.length) return;
      event.preventDefault();
      const removed = new Set(
        lines
          .filter(
            (line) => !ids.includes(line.source) && !ids.includes(line.target),
          )
          .map((line) => line.id),
      );
      update((value) => ({
        ...hideCards(value, ids),
        links: value.links.filter((link) => !removed.has(linkId(link))),
      }));
      if (ids.length) notify(m.wb_stowed());
    }
    window.addEventListener("keydown", keyDown);
    return () => window.removeEventListener("keydown", keyDown);
  }, [drawer, library, flow, update, notify]);

  function vacantPosition(width = CARD_WIDTH, height = 220) {
    const rect = stage.current!.getBoundingClientRect();
    const at = flow.screenToFlowPosition({
      x: rect.left + rect.width * 0.42,
      y: rect.top + rect.height * 0.4,
    });
    const existing = flow.getNodes();
    while (
      existing.some(
        (node) =>
          at.x < node.position.x + (node.width ?? CARD_WIDTH) + 18 &&
          at.x + width + 18 > node.position.x &&
          at.y < node.position.y + (node.height ?? 180) + 18 &&
          at.y + height + 18 > node.position.y,
      )
    )
      at.y += 180;
    return at;
  }
  function reveal(position: Point, width = CARD_WIDTH, withPanel = false) {
    const rect = stage.current!.getBoundingClientRect();
    const zoom = flow.getZoom();
    const panel = withPanel ? Math.min(356, rect.width / 2) : 0;
    void flow.setViewport(
      {
        x: (rect.width - panel) / 2 - (position.x + width / 2) * zoom,
        y: rect.height / 2 - (position.y + 120) * zoom,
        zoom,
      },
      { duration: 180 },
    );
  }
  function place(card: StudyCard, droppedAt?: Point) {
    const position =
      droppedAt ??
      doc.entries[card.id]?.position ??
      positions.get(card.id) ??
      vacantPosition();
    update((value) => {
      const next = placeCard(value, card, position, material.initial.some((item) => item.id === card.id));
      return value.timeline?.enabled ? { ...next, timeline: assignTimelineItem(value.timeline, card.id, null) } : next;
    });
    if (!droppedAt) {
      setDrawer(null);
      reveal(position);
    }
  }
  function createTemplate(
    template: TemplateId,
    droppedAt?: Point,
    singleBlock?: BlockType,
  ) {
    const id = `note:${createAiId("card")}`;
    const card: StudyCard = {
      id,
      kind: template === "frame" ? "frame" : "note",
      text: "",
      ...(template === "frame" ? { sourceUrl: material.sourceUrl } : {}),
    };
    const composition = createComposition(template, id);
    if (template === "frame")
      composition.blocks = composition.blocks.map((block) =>
        block.type === "source" ? { ...block, url: material.sourceUrl } : block,
      );
    if (singleBlock)
      composition.blocks = [createBlock(singleBlock, `${id}:block:0`)];
    const size = templateSize(template);
    const position = droppedAt ?? vacantPosition(size.width, size.height);
    update((value) => {
      const next = patchCard(value, id, { material: card, composition, position, size });
      return value.timeline?.enabled ? { ...next, timeline: assignTimelineItem(value.timeline, id, null) } : next;
    });
    compose(id);
    if (!droppedAt) reveal(position, size.width, true);
  }
  function appendBlock(type: BlockType, id: string | null = selectedId) {
    const card = id && cards.get(id);
    if (!card) {
      createTemplate("blank", undefined, type);
      return;
    }
    if (card.kind === "video") {
      notify(m.wb_video_independent());
      return;
    }
    const block = createBlock(type, `block:${createAiId("block")}`);
    update((value) => {
      const composition = compositionForCard(
        card,
        value.entries[card.id] ?? {},
      );
      return composition.blocks.length < 80
        ? patchCard(value, card.id, {
            composition: {
              ...composition,
              blocks: [...composition.blocks, block],
            },
          })
        : value;
    });
    compose(card.id);
  }
  function detachBlock(sourceId: string, blockId: string) {
    const source = cards.get(sourceId);
    if (!source || source.kind === "video") return;
    const block = compositionForCard(
      source,
      doc.entries[sourceId] ?? {},
    ).blocks.find((item) => item.id === blockId);
    if (!block) return;
    const id = `note:${createAiId("card")}`;
    const size = { width: 360, height: block.type === "image" ? 360 : 260 };
    const position = vacantPosition(size.width, size.height);
    let changed = false;
    update((value) => {
      const next = detachCardBlock(value, source, blockId, id, position, size);
      changed = next !== value;
      return value.timeline?.enabled ? { ...next, timeline: assignTimelineItem(next.timeline!, id, null) } : next;
    });
    if (!changed) {
      notify(m.wb_block_move_failed());
      return;
    }
    compose(id);
    reveal(position, size.width, true);
    notify(m.wb_block_detached());
  }
  function transferBlock(sourceId: string, blockId: string, targetId: string) {
    const source = cards.get(sourceId);
    const target = cards.get(targetId);
    if (!source || !target) return;
    let changed = false;
    update((value) => {
      const next = transferCardBlock(value, source, target, blockId);
      changed = next !== value;
      return next;
    });
    if (!changed) {
      notify(m.wb_block_move_failed());
      return;
    }
    compose(targetId);
    const node = flow.getNode(targetId);
    if (node) reveal(node.position, node.width ?? CARD_WIDTH, true);
    notify(m.wb_block_moved());
  }
  function focusFrames() {
    setDrawer(null);
    void flow.fitView({
      nodes: frames
        .filter((card) => visible.has(card.id))
        .map((card) => ({ id: materialCanvasOwner(card.id, timelineModel, timeline, timelineEnabled) })),
      padding: 0.18,
      maxZoom: 1,
      duration: 180,
    });
  }
  function placeFrames() {
    const missing = frames.filter((card) => !visible.has(card.id));
    if (!missing.length) {
      focusFrames();
      return;
    }
    const columns = Math.min(4, missing.length);
    const at = vacantPosition(
      columns * (FRAME_SIZE.width + FRAME_GAP) - FRAME_GAP,
      Math.ceil(missing.length / columns) * (FRAME_SIZE.height + FRAME_GAP) -
        FRAME_GAP,
    );
    let next = doc;
    let added: StudyCard[] = [];
    update((value) => {
      const result = placeFrameGrid(
        value,
        frames,
        new Set(material.initial.map((card) => card.id)),
        at,
      );
      next = result.doc;
      added = result.added;
      return next;
    });
    if (!added.length) return;
    const rectangles = added.map((card) => {
      const entry = next.entries[card.id]!;
      return { ...entry.position!, ...(entry.size ?? FRAME_SIZE) };
    });
    const x = Math.min(...rectangles.map((rect) => rect.x));
    const y = Math.min(...rectangles.map((rect) => rect.y));
    setDrawer(null);
    void flow.fitBounds(
      {
        x,
        y,
        width: Math.max(...rectangles.map((rect) => rect.x + rect.width)) - x,
        height: Math.max(...rectangles.map((rect) => rect.y + rect.height)) - y,
      },
      { padding: 0.18, duration: 180 },
    );
    notify(m.wb_frames_added());
  }
  function startDrag(event: DragEvent, card: StudyCard) {
    dragging.current = card;
    event.dataTransfer.setData(dragType, card.id);
    event.dataTransfer.effectAllowed = "copyMove";
  }
  function startComponentDrag(event: DragEvent, item: LibraryDrag) {
    componentDragging.current = item;
    event.dataTransfer.setData(componentDragType, JSON.stringify(item));
    event.dataTransfer.effectAllowed = "copy";
  }
  function toggleLibrary() {
    setDrawer(null);
    setLibrary((value) => (value ? null : "library"));
  }
  function toggleDrawer(tab: DrawerTab | "frames") {
    setLibrary(null);
    setDrawer((value) => (value === tab ? null : tab));
  }
  const hidden = [...legacyCards.values()]
    .filter((card) => doc.entries[card.id]?.hidden)
    .map((card) => ({ ...card, note: doc.entries[card.id]?.note ?? card.note }));
  const selectedCard = selectedId ? cards.get(selectedId) : undefined;
  const selectedNode = nodes.find((node) => node.id === selectedId && isStudyNode(node)) as StudyNode | undefined;
  const selected: StudyNode | undefined = selectedCard ? selectedNode ?? {
    id: selectedCard.id, type: selectedCard.kind === "video" ? "video" : "study",
    position: doc.entries[selectedCard.id]?.position ?? { x: 0, y: 0 },
    ...cardSize(selectedCard),
    data: { card: selectedCard, placement: doc.entries[selectedCard.id] ?? emptyPlacement },
  } : undefined;
  const targets = [...visible].filter((id) => id !== selectedId && cards.get(id)?.kind !== "video")
    .map((id) => {
      const card = cards.get(id)!;
      const composition = compositionForCard(card, doc.entries[id] ?? emptyPlacement);
      return { id, label: composition.label || compositionText(composition).slice(0, 40) || m.wb_composite_card() };
    });
  function resolvedConnection(link: Connection | Edge) {
    const source = materialEndpoint(link.source, link.sourceHandle);
    const target = materialEndpoint(link.target, link.targetHandle);
    if (!source || !target || source.id === target.id) return undefined;
    const kind = connectionKind(source.port, target.port);
    const targetCard = cards.get(target.id);
    if (!kind || !cards.has(source.id) || !targetCard ||
      (kind === "ai-reference" && !isAiMaterial(targetCard, doc.entries[target.id]))) return undefined;
    return { source: source.id, target: target.id, kind };
  }

  return (
    <main className="wb-shell" aria-label={m.wb_title()}>
      <header className="wb-toolbar">
        <button
          type="button"
          className="wb-brand"
          onClick={onBack}
          aria-label={m.wb_back()}
        >
          <Layers2 size={21} />
          <strong>Lateron</strong>
        </button>
        <div className="wb-document-pill">
          <Play size={14} fill="currentColor" />
          <div className="wb-document-name">
            <h1>{article.entry.title || m.library_untitled()}</h1>
            {previewPicker && (
              <div className="wb-preview-picker">{previewPicker}</div>
            )}
          </div>
        </div>
        <span className="wb-mode-label">{m.wb_title()}</span>
        <div className="wb-toolbar-actions">
          {memory && <span className="wb-demo-label">{m.wb_local_demo()}</span>}
          <span className="wb-save-state">
            <Check size={12} />
            {saved ? m.wb_saved_local() : m.wb_unsaved()}
          </span>
          <button
            type="button"
            className="wb-frames-toggle"
            onClick={() => toggleDrawer("frames")}
            aria-label={m.wb_frames()}
            aria-pressed={drawer === "frames"}
          >
            <Clapperboard size={16} />
            <span>{m.wb_frames()}</span>
            {!!frames.length && (
              <small aria-hidden="true">{frames.length}</small>
            )}
          </button>
          <button
            type="button"
            className="wb-library-toggle"
            onClick={toggleLibrary}
            aria-label={m.wb_component_library()}
            aria-pressed={library !== null}
          >
            <PanelsTopLeft size={16} />
            <span>{m.wb_component_library()}</span>
          </button>
          {!preview && /^https?:\/\//i.test(material.sourceUrl) && (
            <a
              className="wb-icon"
              href={material.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              title={m.reader_media_open_original()}
              aria-label={m.reader_media_open_original()}
            >
              <ExternalLink size={16} />
            </a>
          )}
          {preview && (
            <span className="wb-guest-badge">{m.wb_guest_preview()}</span>
          )}
        </div>
      </header>
      <div className="wb-workspace">
        <nav className="wb-rail" aria-label={m.wb_title()}>
          <button
            className="wb-rail-button wb-rail-active"
            type="button"
            onClick={onBack}
            aria-label={m.wb_back()}
            title={m.wb_back()}
          >
            <BookOpen size={20} />
          </button>
          <button
            className="wb-rail-button"
            type="button"
            onClick={toggleLibrary}
            aria-label={m.wb_component_library()}
            title={m.wb_component_library()}
            aria-pressed={library !== null}
          >
            <PanelsTopLeft size={19} />
          </button>
          <button
            className="wb-rail-button"
            type="button"
            onClick={() => createTemplate("note")}
            aria-label={m.wb_new_note()}
            title={m.wb_new_note()}
          >
            <StickyNote size={19} />
          </button>
          <button
            className="wb-rail-button"
            type="button"
            onClick={() => toggleDrawer("hidden")}
            aria-label={m.wb_hidden()}
            title={m.wb_hidden()}
            aria-pressed={drawer === "hidden"}
          >
            <Archive size={19} />
            {!!hidden.length && <small>{hidden.length}</small>}
          </button>
          <div className="wb-rail-bottom">
            <button
              className="wb-rail-button"
              type="button"
              onClick={onBack}
              aria-label={m.wb_back()}
              title={m.wb_back()}
            >
              <ArrowLeft size={19} />
            </button>
          </div>
        </nav>
        <div
          className="wb-stage"
          ref={stage}
          onDoubleClick={(event) => {
            if (
              event.target instanceof Element &&
              event.target.classList.contains("react-flow__pane")
            )
              createTemplate(
                "note",
                flow.screenToFlowPosition({
                  x: event.clientX,
                  y: event.clientY,
                }),
              );
          }}
          onDragOver={(event) => {
            if (dragging.current || componentDragging.current || trackDragging.current) {
              event.preventDefault();
              event.dataTransfer.dropEffect = componentDragging.current
                ? "copy"
                : "move";
            }
          }}
          onDrop={(event) => {
            if (
              !(event.target instanceof Element) ||
              !event.target.closest(".react-flow")
            )
              return;
            const track = trackDragging.current;
            if (track && event.dataTransfer.getData(timelineDragType) === track) {
              event.preventDefault();
              trackDragging.current = null;
              const group = event.target.closest<HTMLElement>("[data-track-dropzone]")?.dataset.trackDropzone;
              if (group) timelineWorkspace.join(track, group);
              else timelineWorkspace.detach(track, flow.screenToFlowPosition({ x: event.clientX, y: event.clientY }));
              return;
            }
            const item = componentDragging.current;
            if (
              item &&
              event.dataTransfer.getData(componentDragType) ===
                JSON.stringify(item)
            ) {
              componentDragging.current = null;
              event.preventDefault();
              if (event.target.closest("[data-board-video]")) {
                notify(m.wb_video_independent());
                return;
              }
              const target =
                event.target.closest<HTMLElement>("[data-timeline-item]")?.dataset.timelineItem ??
                event.target.closest<HTMLElement>("[data-board-card]")?.dataset.boardCard;
              const position = flow.screenToFlowPosition({
                x: event.clientX,
                y: event.clientY,
              });
              if (item.type === "block" && target)
                appendBlock(item.block, target);
              else
                createTemplate(
                  item.type === "template" ? item.template : "blank",
                  position,
                  item.type === "block" ? item.block : undefined,
                );
              return;
            }
            const card = dragging.current;
            dragging.current = null;
            if (!card || event.dataTransfer.getData(dragType) !== card.id)
              return;
            event.preventDefault();
            place(
              card,
              flow.screenToFlowPosition({ x: event.clientX, y: event.clientY }),
            );
          }}
        >
          <BoardActions.Provider value={actions}>
            <TimelineActions.Provider value={timelineWorkspace.actions}>
            <ReactFlow<CanvasNode, Edge>
              nodes={nodes}
              edges={edges}
              nodeTypes={nodeTypes}
              defaultViewport={initialView}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onPaneClick={() => setSelectedId(null)}
              onNodeClick={(event, node) => {
                const item = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-timeline-item]")?.dataset.timelineItem : undefined;
                setSelectedId(item ?? (isStudyNode(node) ? node.id : null));
              }}
              onNodeDoubleClick={(event, node) => {
                if (isStudyNode(node) &&
                  event.target instanceof Element &&
                  event.target.closest(".wb-card-head,.wb-video-grip") &&
                  !event.target.closest("button,input,textarea,a")
                )
                  compose(node.id);
              }}
              onSelectionChange={({ nodes: selected }) => {
                if (selected.length === 1 && isStudyNode(selected[0]!)) setSelectedId(selected[0]!.id);
                else if (selected.length > 1) setSelectedId(null);
              }}
              onNodeDragStop={(event, node, moved) => {
                if (node.type === "timeline-track" && isTimelineNode(node) && node.data.view.detached &&
                  "clientX" in event && "clientY" in event) {
                  const group = document.elementsFromPoint(event.clientX, event.clientY)
                    .map((element) => element.closest<HTMLElement>("[data-track-dropzone]")?.dataset.trackDropzone)
                    .find((id) => id && id !== node.id);
                  if (group) { timelineWorkspace.join(node.data.view.detached, group); return; }
                }
                savePositions(moved.length ? moved : [node]);
              }}
              onKeyUp={(event) => {
                if (
                  event.key.startsWith("Arrow") &&
                  event.target instanceof Element &&
                  !event.target.closest(
                    "input,textarea,select,[contenteditable=true]",
                  )
                )
                  savePositions(
                    flow.getNodes().filter((node) => node.selected),
                  );
              }}
              onConnect={(link) => { const relation = resolvedConnection(link); if (relation) connect(relation.source, relation.target, relation.kind); }}
              isValidConnection={(link) => !!resolvedConnection(link)}
              onMoveStart={() => {
                if (stage.current) stage.current.dataset.moving = "true";
              }}
              onMoveEnd={(_event, viewport) => {
                if (stage.current) delete stage.current.dataset.moving;
                const old = doc.viewport ?? initialView;
                if (
                  old.x !== viewport.x ||
                  old.y !== viewport.y ||
                  old.zoom !== viewport.zoom
                )
                  update((value) => ({ ...value, viewport }));
              }}
              deleteKeyCode={null}
              zoomOnDoubleClick={false}
              zoomOnScroll
              zoomOnPinch
              minZoom={0.2}
              maxZoom={2}
              panOnDrag={pan ? true : [1, 2]}
              selectionOnDrag={!pan}
              selectionMode={SelectionMode.Partial}
              panActivationKeyCode="Space"
              defaultEdgeOptions={{
                style: { stroke: "var(--wb-connection)", strokeWidth: 1.25 },
              }}
              ariaLabelConfig={{
                "controls.zoomIn.ariaLabel": m.wb_zoom_in(),
                "controls.zoomOut.ariaLabel": m.wb_zoom_out(),
                "controls.fitView.ariaLabel": m.wb_fit(),
              }}
            >
              <Background gap={32} size={0.8} />
              <Controls showInteractive={false} />
              <ZoomLabel />
              {!library && (
                <MiniMap<CanvasNode>
                  pannable
                  zoomable
                  ariaLabel={m.wb_overview()}
                  nodeColor={(node) =>
                    isTimelineNode(node) ? "#d6e1df" : node.type === "video"
                      ? "#6f7a7d"
                      : node.data.placement.composition?.tone === "warm"
                        ? "#e6d3ad"
                        : node.data.placement.composition?.tone === "blue"
                          ? "#bdcfde"
                          : "#d8d6d1"
                  }
                  nodeBorderRadius={7}
                  maskColor="rgba(247, 245, 241, 0.64)"
                />
              )}
            </ReactFlow>
            </TimelineActions.Provider>
          </BoardActions.Provider>
          {!library && (
            <span className="wb-overview-label">{m.wb_overview()}</span>
          )}
          <div className="wb-dock" role="toolbar" aria-label={m.wb_title()}>
            <button
              type="button"
              aria-label={m.wb_select_tool()}
              title={m.wb_select_tool()}
              aria-pressed={!pan}
              onClick={() => setPan(false)}
            >
              <MousePointer2 size={20} />
            </button>
            <button
              type="button"
              aria-label={m.wb_pan_tool()}
              title={m.wb_pan_tool()}
              aria-pressed={pan}
              onClick={() => setPan(true)}
            >
              <Hand size={20} />
            </button>
            <i />
            <button
              type="button"
              aria-label={m.wb_new_note()}
              title={m.wb_new_note()}
              onClick={() => createTemplate("note")}
            >
              <StickyNote size={20} />
            </button>
            <button
              type="button"
              aria-label={m.wb_component_library()}
              title={m.wb_component_library()}
              aria-pressed={library !== null}
              onClick={toggleLibrary}
            >
              <PanelsTopLeft size={20} />
              <Plus className="wb-dock-plus" size={10} />
            </button>
            <button
              type="button"
              aria-label={m.wb_new_question()}
              title={m.wb_new_question()}
              onClick={() => createTemplate("ai")}
            >
              <Sparkles size={20} />
            </button>
            <i />
            <button
              type="button"
              aria-label={m.reader_media_subtitles()}
              title={m.reader_media_subtitles()}
              aria-pressed={drawer === "subtitles"}
              onClick={() => toggleDrawer("subtitles")}
            >
              <Captions size={21} />
            </button>
          </div>
          <span className="wb-board-hint">{m.wb_board_hint()}</span>
          {library && (
            <BoardLibrary
              tab={library}
              setTab={setLibrary}
              close={() => setLibrary(null)}
              selected={selected}
              targets={targets}
              detachBlock={detachBlock}
              transferBlock={transferBlock}
              insert={createTemplate}
              addBlock={appendBlock}
              startDrag={startComponentDrag}
              endDrag={() => {
                componentDragging.current = null;
              }}
              edit={edit}
              editBlock={editContentBlock}
            />
          )}
          {drawer === "tracks" && timelineEnabled && (
            <BoardTracksPanel state={timeline} selected={managerSelection} close={() => setDrawer(null)}
              combine={timelineWorkspace.combine} detach={timelineWorkspace.detach} />
          )}
          {drawer === "frames" && (
            <BoardFrames
              frames={frames}
              visible={visible}
              demo={!!preview}
              close={() => setDrawer(null)}
              create={() => createTemplate("frame")}
              place={place}
              placeAll={placeFrames}
              focus={focusFrames}
              replay={play}
              canReplay={canReplay}
              drag={startDrag}
              endDrag={() => {
                dragging.current = null;
              }}
            />
          )}
          {drawer && drawer !== "frames" && drawer !== "tracks" && (
            <BoardDrawer
              tab={drawer}
              setTab={setDrawer}
              close={() => setDrawer(null)}
              tracks={material.tracks}
              baseCues={material.baseCues}
              sourceUrl={material.sourceUrl}
              hidden={hidden}
              visible={visible}
              replay={play}
              canReplay={canReplay}
              place={place}
              drag={startDrag}
              endDrag={() => {
                dragging.current = null;
              }}
            />
          )}
          {(!saved || notice) && (
            <div className="wb-status" role="status">
              {!saved ? m.wb_unsaved() : notice?.text}
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
