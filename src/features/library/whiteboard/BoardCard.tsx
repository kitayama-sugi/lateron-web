import { createContext, memo, useContext } from "react";
import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import {
  Archive,
  BookOpen,
  Clapperboard,
  ListTree,
  Play,
  Quote,
  Sparkles,
  StickyNote,
  Volume2,
} from "lucide-react";
import * as m from "../../../paraglide/messages.js";
import type { Placement } from "./document";
import { clockTime, type StudyCard } from "./materials";
import { BoardQuestion } from "./BoardQuestion";

export type StudyNode = Node<
  {
    card: StudyCard;
    placement: Placement;
    sources?: StudyCard[];
    choices?: StudyCard[];
  },
  "study"
>;

export const BoardActions = createContext<{
  demo: boolean;
  canReplay: (card: StudyCard) => boolean;
  replay: (card: StudyCard) => void;
  edit: (id: string, patch: Placement) => void;
  hide: (id: string) => void;
  connect: (source: string, target: string) => void;
} | null>(null);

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

function pronounce(card: StudyCard) {
  const utterance = new SpeechSynthesisUtterance(card.text);
  utterance.lang =
    card.language ||
    (/[ぁ-ヿ]/.test(card.text + (card.sentence ?? ""))
      ? "ja-JP"
      : /[가-힣]/.test(card.text)
        ? "ko-KR"
        : /[\u3400-\u9fff]/.test(card.text)
          ? "zh-CN"
          : "en-US");
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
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
}: NodeProps<StudyNode>) {
  const actions = useContext(BoardActions)!;
  const { card, placement } = data;
  const isAi = card.kind === "note" && placement.ai === true;
  const Icon = isAi ? Sparkles : icons[card.kind];
  const note = placement.note ?? card.note ?? "";
  const label = kindLabel(card, isAi);
  const canSpeak =
    typeof window !== "undefined" &&
    "speechSynthesis" in window &&
    "SpeechSynthesisUtterance" in window;
  return (
    <article
      className={`wb-card wb-${isAi ? "question-card" : card.kind}`}
      data-card-kind={card.kind}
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
        <Icon size={15} aria-hidden="true" />
        <span>{label}</span>
        <button
          type="button"
          className="wb-icon wb-stow nodrag"
          aria-label={m.wb_stow()}
          title={m.wb_stow()}
          onClick={() => actions.hide(id)}
        >
          <Archive size={14} />
        </button>
      </header>
      {card.imageUrl && (
        <img
          className="wb-frame-image"
          src={card.imageUrl}
          alt={
            card.kind === "video"
              ? ""
              : m.wb_frame_at({ time: clockTime(card.startMs ?? 0) })
          }
          draggable={false}
          referrerPolicy="no-referrer"
        />
      )}
      <div className="wb-card-body">
        {card.startMs !== undefined && actions.canReplay(card) && (
          <button
            className="wb-time nodrag"
            type="button"
            title={m.wb_play_at({ time: clockTime(card.startMs) })}
            onClick={() => actions.replay(card)}
          >
            <Play size={11} fill="currentColor" />
            {card.kind === "video" &&
              (card.startMs ? m.wb_resume() : m.reader_media_play_video())}
            {clockTime(card.startMs)}
            {card.kind === "video" &&
              !!card.durationMs &&
              ` / ${clockTime(card.durationMs)}`}
            {card.kind === "word" && <span>{m.reader_sentence_replay()}</span>}
          </button>
        )}
        {card.kind === "video" && !!card.durationMs && (
          <progress
            aria-label={m.wb_video_progress()}
            max={card.durationMs}
            value={card.startMs ?? 0}
          />
        )}
        {card.kind === "word" ? (
          <>
            <div className="wb-word-row">
              <strong lang={card.language}>{card.text}</strong>
              <button
                type="button"
                className="wb-icon nodrag"
                title={m.wb_listen()}
                aria-label={m.wb_listen()}
                disabled={!canSpeak}
                onClick={() => pronounce(card)}
              >
                <Volume2 size={16} />
              </button>
            </div>
            {card.meaning && <p>{card.meaning}</p>}
            {card.sentence && <blockquote>{card.sentence}</blockquote>}
          </>
        ) : (
          card.kind !== "note" &&
          card.kind !== "timestamp" && <p className="wb-primary">{card.text}</p>
        )}
        {card.translation && (
          <p className="wb-translation">{card.translation}</p>
        )}
        {(card.kind === "frame" || (card.kind === "note" && !isAi)) && (
          <textarea
            className="wb-writing nodrag nopan nowheel"
            rows={card.kind === "note" ? 4 : 2}
            aria-label={card.kind === "frame" ? m.wb_annotation() : m.wb_note()}
            placeholder={
              card.kind === "frame" ? m.wb_annotation_hint() : m.wb_note_hint()
            }
            value={note}
            onChange={(e) => actions.edit(id, { note: e.target.value })}
          />
        )}
        {card.kind !== "frame" && card.kind !== "note" && note && (
          <p className="wb-saved-note nowheel">{note}</p>
        )}
        {isAi && (
          <BoardQuestion
            demo={actions.demo}
            placement={placement}
            sources={data.sources ?? []}
            choices={data.choices ?? []}
            onLink={(source) => actions.connect(source, id)}
            onEdit={(patch) => actions.edit(id, patch)}
          />
        )}
        {card.kind === "note" && !isAi && (
          <button
            type="button"
            className="wb-convert nodrag"
            onClick={() => actions.edit(id, { ai: true })}
          >
            <Sparkles size={13} />
            {m.wb_convert()}
          </button>
        )}
      </div>
    </article>
  );
});
