import { previewCards } from "../preview/lesson";
import {
  Background,
  Controls,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Edge,
} from "@xyflow/react";
import { useHydrated } from "@tanstack/react-router";
import {
  Archive,
  ArrowLeft,
  PanelsTopLeft,
  Plus,
  Sparkles,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
} from "react";
import * as m from "../../../paraglide/messages.js";
import {
  sessionRevision,
  useSessionToken,
  useVerifiedUserId,
} from "../../auth/session";
import { createReaderMediaIndex } from "../reader/media";
import { officialVideoEmbed } from "../reader/official-video";
import type { OfficialReplay } from "../reader/ReaderOfficialVideo";
import { createAiId } from "../ai/history";
import type { LibraryArticle } from "../types";
import {
  BoardActions,
  BoardCard,
  kindLabel,
  type StudyNode,
} from "./BoardCard";
import { BoardDrawer, type DrawerTab } from "./BoardDrawer";
import { BoardPlayer } from "./BoardPlayer";
import {
  boardCards,
  connectCards,
  hideCards,
  linkedCards,
  linkId,
  patchCard,
  placeCard,
  type Placement,
  type Point,
} from "./document";
import {
  CARD_WIDTH,
  CHAPTER_WIDTH,
  VIDEO_OFFSET,
  initialLayout,
} from "./layout";
import { collectMaterials, type StudyCard } from "./materials";
import { useBoardDocument } from "./useBoardDocument";
import "@xyflow/react/dist/style.css";
import "./whiteboard.css";

interface WhiteboardProps {
  article: LibraryArticle;
  onBack: () => void;
  preview?: boolean;
}

const nodeTypes = { study: BoardCard };
const dragType = "application/x-lateron-study-card";

export function Whiteboard(props: WhiteboardProps) {
  const hydrated = useHydrated();
  const owner = useVerifiedUserId();
  const token = useSessionToken();
  const scope = props.preview
    ? "preview"
    : owner
      ? `user:${owner}`
      : !token && import.meta.env.DEV
        ? "dev-preview"
        : null;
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
        storageKey={
          scope &&
          `lateron.whiteboard.v1:${JSON.stringify([scope, props.article.entry.id])}`
        }
      />
    </ReactFlowProvider>
  );
}

function BoardCanvas({
  article,
  onBack,
  preview,
  storageKey,
}: WhiteboardProps & { storageKey: string | null }) {
  const stage = useRef<HTMLDivElement>(null);
  const dragging = useRef<StudyCard | null>(null);
  const flow = useReactFlow<StudyNode, Edge>();
  const media = useMemo(
    () =>
      createReaderMediaIndex(
        article.metadata,
        article.entry.canonicalUrl,
        article.entry.coverUrl,
      ),
    [article.metadata, article.entry.canonicalUrl, article.entry.coverUrl],
  );
  const material = useMemo(
    () => collectMaterials(article, article.markdown, media,
      preview ? previewCards(String(article.metadata.platformId), article.entry.canonicalUrl) : undefined),
    [article, media, preview],
  );
  const { doc, update, saved } = useBoardDocument(storageKey);
  const positions = useMemo(
    () => initialLayout(material.initial),
    [material.initial],
  );
  const cards = useMemo(
    () => boardCards(material.initial, doc),
    [material.initial, doc.entries],
  );
  const [nodes, setNodes, onNodesChange] = useNodesState<StudyNode>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [drawer, setDrawer] = useState<DrawerTab | null>(null);
  const [expanded, setExpanded] = useState(true);
  const [replay, setReplay] = useState<OfficialReplay>();
  const [initialView] = useState(
    () =>
      doc.viewport ?? {
        x:
          (window.innerWidth < 700 ? 18 : 38) +
          (material.initial[0]?.kind === "video"
            ? VIDEO_OFFSET * (window.innerWidth < 700 ? 0.77 : 0.93)
            : 0),
        y: 32,
        zoom: window.innerWidth < 700 ? 0.77 : 0.93,
      },
  );
  const [notice, setNotice] = useState(0);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(0), 2800);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const currentSource = replay?.sourceUrl ?? material.sourceUrl;
  const embedFor = useCallback(
    (url: string) => media.officialPlayback && url === material.sourceUrl
      ? officialVideoEmbed(url, media.platformId) : undefined,
    [media, material.sourceUrl],
  );
  const canReplay = useCallback(
    (card: StudyCard) =>
      card.startMs !== undefined &&
      !!embedFor(card.sourceUrl || material.sourceUrl),
    [embedFor, material.sourceUrl],
  );
  const play = useCallback(
    (card: StudyCard) => {
      if (card.startMs === undefined || !canReplay(card)) return;
      const startMs = card.startMs;
      setExpanded(true);
      setReplay((last) => ({
        startMs,
        sourceUrl: card.sourceUrl || material.sourceUrl,
        revision: (last?.revision ?? 0) + 1,
      }));
    },
    [canReplay, material.sourceUrl],
  );
  const edit = useCallback(
    (id: string, patch: Placement) =>
      update((value) => patchCard(value, id, patch)),
    [update],
  );
  const hide = useCallback(
    (id: string) => {
      update((value) => hideCards(value, [id]));
      setNotice((n) => n + 1);
    },
    [update],
  );
  const connect = useCallback(
    (source: string, target: string) => {
      if (!cards.has(source) || !cards.has(target)) return;
      update((value) => connectCards(value, source, target));
    },
    [cards, update],
  );
  const actions = useMemo(
    () => ({ demo: !!preview, canReplay, replay: play, edit, hide, connect }),
    [preview, canReplay, play, edit, hide, connect],
  );
  const visible = useMemo(
    () => new Set([...cards.keys()].filter((id) => !doc.entries[id]?.hidden)),
    [cards, doc.entries],
  );

  useLayoutEffect(() => {
    setNodes((old) => {
      const previous = new Map(old.map((node) => [node.id, node]));
      return [...visible].map((id) => {
        const card = cards.get(id)!;
        const placement = doc.entries[id] ?? {};
        const existing = previous.get(id);
        const sources = placement.ai ? linkedCards(id, cards, doc) : undefined;
        const choices =
          sources &&
          [...visible]
            .filter(
              (peer) => peer !== id && !sources.some((s) => s.id === peer),
            )
            .map((peer) => ({
              ...cards.get(peer)!,
              note: doc.entries[peer]?.note ?? cards.get(peer)?.note,
            }));
        return {
          ...existing,
          id,
          type: "study",
          dragHandle: ".wb-card-head",
          ariaLabel:
            kindLabel(card, placement.ai) +
            " " +
            (card.text || placement.note || ""),
          position: (existing?.dragging && existing.position) ||
            placement.position ||
            positions.get(id) || { x: 0, y: 0 },
          style: {
            width: card.kind === "chapter" ? CHAPTER_WIDTH : CARD_WIDTH,
          },
          data: { card, placement, sources, choices },
        };
      });
    });
    setEdges((old) => {
      const selected = new Set(
        old.filter((edge) => edge.selected).map((edge) => edge.id),
      );
      const chapters = material.initial.filter(
        (card) => card.kind === "chapter" && visible.has(card.id),
      );
      const trunk: Edge[] = chapters.slice(1).map((chapter, i) => ({
        id: `trunk:${chapter.id}`,
        source: chapters[i]!.id,
        target: chapter.id,
        sourceHandle: "next",
        targetHandle: "prev",
        type: "straight",
        className: "wb-trunk",
        selectable: false,
        deletable: false,
        focusable: false,
      }));
      return [
        ...trunk,
        ...doc.links
          .filter(
            (link) => visible.has(link.source) && visible.has(link.target),
          )
          .map((link) => ({
            ...link,
            id: linkId(link),
            sourceHandle: "out",
            targetHandle: "in",
            selected: selected.has(linkId(link)),
          })),
      ];
    });
  }, [cards, doc, material.initial, positions, visible, setNodes, setEdges]);

  const savePositions = useCallback(
    (moved: StudyNode[]) => {
      if (!moved.length) return;
      update((value) => {
        const entries = { ...value.entries };
        for (const node of moved)
          entries[node.id] = { ...entries[node.id], position: node.position };
        return { ...value, entries };
      });
    },
    [update],
  );

  useEffect(() => {
    function keyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && drawer) {
        setDrawer(null);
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
        .filter((n) => n.selected)
        .map((n) => n.id);
      const lines = flow
        .getEdges()
        .filter((e) => e.selected && e.deletable !== false);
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
      if (ids.length) setNotice((n) => n + 1);
    }
    window.addEventListener("keydown", keyDown);
    return () => window.removeEventListener("keydown", keyDown);
  }, [drawer, flow, update]);

  function vacantPosition() {
    const rect = stage.current!.getBoundingClientRect();
    const at = flow.screenToFlowPosition({
      x: rect.left + rect.width * 0.45,
      y: rect.top + rect.height * 0.4,
    });
    const existing = flow.getNodes();
    while (
      existing.some(
        (n) =>
          Math.abs(n.position.x - at.x) < CARD_WIDTH + 16 &&
          Math.abs(n.position.y - at.y) < (n.measured?.height ?? 180) + 16,
      )
    ) {
      at.y += 180;
    }
    return at;
  }
  function reveal(position: Point) {
    void flow.setCenter(position.x + CARD_WIDTH / 2, position.y + 100, {
      zoom: flow.getZoom(),
      duration: 180,
    });
  }
  function place(card: StudyCard, droppedAt?: Point) {
    const position =
      droppedAt ??
      doc.entries[card.id]?.position ??
      positions.get(card.id) ??
      vacantPosition();
    update((value) =>
      placeCard(
        value,
        card,
        position,
        material.initial.some((c) => c.id === card.id),
      ),
    );
    if (!droppedAt) {
      setDrawer(null);
      reveal(position);
    }
  }
  function createNote(ai: boolean, droppedAt?: Point) {
    const card: StudyCard = {
      id: `note:${createAiId("memo")}`,
      kind: "note",
      text: "",
    };
    const position = droppedAt ?? vacantPosition();
    update((value) =>
      patchCard(value, card.id, { material: card, position, ai }),
    );
    if (!droppedAt) reveal(position);
  }
  function startDrag(event: DragEvent, card: StudyCard) {
    dragging.current = card;
    event.dataTransfer.setData(dragType, card.id);
    event.dataTransfer.effectAllowed = "copyMove";
  }
  const hidden = [...cards.values()]
    .filter((card) => !visible.has(card.id))
    .map((card) => ({
      ...card,
      note: doc.entries[card.id]?.note ?? card.note,
    }));
  const embed = embedFor(currentSource);

  return (
    <main className="wb-shell" aria-label={m.wb_title()}>
      <header className="wb-toolbar">
        <button
          type="button"
          className="wb-back"
          onClick={onBack}
          aria-label={m.wb_back()}
        >
          <ArrowLeft size={17} />
          <span>{m.wb_back()}</span>
        </button>
        <div className="wb-heading">
          <PanelsTopLeft size={17} />
          <span>{m.wb_title()}</span>
          <h1>{article.entry.title || m.library_untitled()}</h1>
        </div>
        <div className="wb-toolbar-actions">
          <button
            type="button"
            className="wb-tool"
            aria-label={m.wb_hidden()}
            title={m.wb_hidden()}
            aria-pressed={drawer === "hidden"}
            onClick={() => setDrawer((v) => (v === "hidden" ? null : "hidden"))}
          >
            <Archive size={16} />
            <span>{m.wb_hidden()}</span>
            <small>{hidden.length}</small>
          </button>
          <button
            type="button"
            className="wb-tool"
            aria-label={m.wb_new_note()}
            title={m.wb_new_note()}
            onClick={() => createNote(false)}
          >
            <Plus size={16} />
            <span>{m.wb_note()}</span>
          </button>
          <button
            type="button"
            className="wb-tool wb-primary-action"
            aria-label={m.wb_new_question()}
            title={m.wb_new_question()}
            onClick={() => createNote(true)}
          >
            <Sparkles size={15} />
            <span>{m.wb_question()}</span>
          </button>
        </div>
      </header>
      <div
        className="wb-stage"
        ref={stage}
        onDoubleClick={(e) => {
          if (
            e.target instanceof Element &&
            e.target.classList.contains("react-flow__pane")
          )
            createNote(
              false,
              flow.screenToFlowPosition({ x: e.clientX, y: e.clientY }),
            );
        }}
        onDragOver={(e) => {
          if (dragging.current && e.dataTransfer.types.includes(dragType)) {
            e.preventDefault();
            e.dataTransfer.dropEffect = "move";
          }
        }}
        onDrop={(e) => {
          const card = dragging.current;
          dragging.current = null;
          if (
            !card ||
            e.dataTransfer.getData(dragType) !== card.id ||
            !(e.target instanceof Element) ||
            !e.target.closest(".react-flow")
          )
            return;
          e.preventDefault();
          place(
            card,
            flow.screenToFlowPosition({ x: e.clientX, y: e.clientY }),
          );
        }}
      >
        <BoardActions.Provider value={actions}>
          <ReactFlow<StudyNode, Edge>
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            defaultViewport={initialView}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onNodeDragStop={(_event, node, moved) =>
              savePositions(moved.length ? moved : [node])
            }
            onKeyUp={(e) => {
              if (
                e.key.startsWith("Arrow") &&
                e.target instanceof Element &&
                !e.target.closest("input,textarea,select")
              )
                savePositions(flow.getNodes().filter((n) => n.selected));
            }}
            onConnect={(link) => connect(link.source, link.target)}
            isValidConnection={(link) => link.source !== link.target}
            onMoveEnd={(_event, viewport) => {
              const previous = doc.viewport ?? initialView;
              if (
                previous.x !== viewport.x ||
                previous.y !== viewport.y ||
                previous.zoom !== viewport.zoom
              )
                update((value) => ({ ...value, viewport }));
            }}
            deleteKeyCode={null}
            zoomOnDoubleClick={false}
            minZoom={0.2}
            maxZoom={2}
            ariaLabelConfig={{
              "controls.zoomIn.ariaLabel": m.wb_zoom_in(),
              "controls.zoomOut.ariaLabel": m.wb_zoom_out(),
              "controls.fitView.ariaLabel": m.wb_fit(),
            }}
          >
            <Background gap={22} size={1.1} />
            <Controls showInteractive={false} />
          </ReactFlow>
        </BoardActions.Provider>
        {(embed || media.officialPlayback) && (
          <BoardPlayer
            embed={embed}
            sourceUrl={currentSource}
            replay={replay}
            expanded={expanded}
            onExpand={() => setExpanded((v) => !v)}
            drawerOpen={drawer === "subtitles"}
            onToggleDrawer={() =>
              setDrawer((tab) => (tab === "subtitles" ? null : "subtitles"))
            }
          />
        )}
        {drawer && (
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
        {(!saved || notice > 0) && (
          <div className="wb-status" role="status">
            {saved ? m.wb_stowed() : m.wb_unsaved()}
          </div>
        )}
      </div>
    </main>
  );
}
