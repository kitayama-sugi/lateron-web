import { memo, useContext } from "react";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import {
  Archive,
  BookOpen,
  Clapperboard,
  GripHorizontal,
  ListTree,
  PanelsTopLeft,
  Play,
  Quote,
  Sparkles,
  StickyNote,
} from "lucide-react";
import * as m from "../../../paraglide/messages.js";
import { BoardActions, type StudyNode } from "./context";
import { BoardBlockView } from "./BoardBlocks";
import { BoardResize } from "./BoardResize";
import { compositionForCard } from "./blocks";
import type { StudyCard } from "./materials";
import { captureCardWheel } from "./wheel";

export { BoardActions, type StudyNode } from "./context";

export function kindLabel(card: StudyCard, ai = false) {
  switch (card.kind) {
    case "video":
      return m.wb_video();
    case "timestamp":
      return m.wb_timestamp();
    case "answer":
      return m.wb_saved_answer();
    case "chapter":
      return m.wb_chapter();
    case "frame":
      return card.imageUrl ? m.wb_frame() : m.wb_subtitle_note();
    case "highlight":
      return m.wb_highlight();
    case "word":
      return m.wb_word();
    case "note":
      return ai ? m.wb_question() : m.wb_note();
  }
}
const icons = {
  video: Play,
  timestamp: StickyNote,
  answer: Sparkles,
  chapter: ListTree,
  frame: Clapperboard,
  highlight: Quote,
  word: BookOpen,
  note: StickyNote,
};

export const BoardCard = memo(function BoardCard({
  id,
  data,
  selected,
}: NodeProps<StudyNode>) {
  const actions = useContext(BoardActions)!;
  const { card, placement } = data;
  const composition = compositionForCard(card, placement);
  const isAi = composition.blocks.some((block) => block.type === "ai");
  const Icon = isAi ? Sparkles : icons[card.kind];
  const label = composition.label || kindLabel(card, isAi);
  const imageIndex =
    composition.layout === "media"
      ? composition.blocks.findIndex((block) => block.type === "image")
      : -1;
  const renderBlock = (block: (typeof composition.blocks)[number]) => (
    <BoardBlockView
      key={block.id}
      block={block}
      card={card}
      placement={placement}
      demo={actions.demo}
      sources={data.sources ?? []}
      choices={data.choices ?? []}
      canReplay={actions.canReplay}
      replay={actions.replay}
      connect={(source) => actions.connect(source, id, "ai-reference")}
      onChange={(patch) => actions.editBlock(id, block.id, patch)}
    />
  );
  return (
    <>
      <BoardResize id={id} selected={!!selected} />
      <article
        className={`wb-card wb-${card.kind} wb-tone-${composition.tone}${isAi ? " wb-question-card" : ""}`}
        data-card-kind={card.kind}
        data-board-card={id}
      >
        <Handle
          type="target"
          position={Position.Left}
          id="in"
          title={m.wb_connect_here()}
        />
        <Handle
          type="source"
          position={Position.Right}
          id="out"
          title={m.wb_connect_from()}
        />
        <Handle type="source" position={Position.Bottom} id="ai-out" className="wb-ai-handle" style={{ left: "74%" }} title={m.tl_reference_hint()} />
        {isAi && <Handle type="target" position={Position.Bottom} id="ai-in" className="wb-ai-handle" style={{ left: "26%" }} title={m.tl_reference_hint()} />}
        {card.kind === "chapter" && (
          <>
            <Handle
              type="target"
              position={Position.Top}
              id="prev"
              isConnectable={false}
              className="wb-trunk-handle"
            />
            <Handle
              type="source"
              position={Position.Bottom}
              id="next"
              isConnectable={false}
              className="wb-trunk-handle"
            />
          </>
        )}
        <header className="wb-card-head">
          <Icon size={14} aria-hidden="true" />
          <span>{label}</span>
          <div className="wb-card-actions">
            <button
              type="button"
              className="wb-icon nodrag"
              aria-label={m.wb_compose()}
              title={m.wb_compose()}
              onClick={() => actions.compose(id)}
            >
              <PanelsTopLeft size={14} />
            </button>
            <button
              type="button"
              className="wb-icon nodrag"
              aria-label={m.wb_stow()}
              title={m.wb_stow()}
              onClick={() => actions.hide(id)}
            >
              <Archive size={14} />
            </button>
          </div>
          <GripHorizontal
            className="wb-card-grip"
            size={15}
            aria-hidden="true"
          />
        </header>
        <div
          className={`wb-card-body nodrag nopan wb-layout-${composition.layout}${imageIndex < 0 ? " wb-no-media" : ""}`}
          onWheelCapture={captureCardWheel}
        >
          {imageIndex >= 0 ? (
            <>
              <div className="wb-media-column">
                {renderBlock(composition.blocks[imageIndex]!)}
              </div>
              <div className="wb-content-column">
                {composition.blocks
                  .filter((_block, i) => i !== imageIndex)
                  .map(renderBlock)}
              </div>
            </>
          ) : (
            composition.blocks.map(renderBlock)
          )}
          {!composition.blocks.length && (
            <button
              type="button"
              className="wb-empty-card nodrag"
              onClick={() => actions.compose(id)}
            >
              <PanelsTopLeft size={22} />
              <span>{m.wb_empty_blocks()}</span>
            </button>
          )}
        </div>
      </article>
    </>
  );
});
