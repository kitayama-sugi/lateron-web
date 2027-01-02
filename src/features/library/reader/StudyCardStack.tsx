import { useEffect, useId, useMemo, useRef, type CSSProperties } from "react";
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  Image as ImageIcon,
  NotebookPen,
  Play,
  Quote,
} from "lucide-react";
import * as m from "../../../paraglide/messages.js";
import { clockTime, type StudyCard } from "./study-materials";
import { studyStackCards } from "./study-transcript";
import { StudyFrameDeck } from "./StudyFrameDeck";
import "../../../styles/reader/study-cards.css";

function cardKind(card: StudyCard) {
  if (card.kind === "frame" && card.imageUrl) return "frame";
  if (card.kind === "word") return "word";
  return card.text.trim() ? "sentence" : "note";
}

function CardLabel({ card }: { card: StudyCard }) {
  const kind = cardKind(card);
  const Icon =
    kind === "frame"
      ? ImageIcon
      : kind === "word"
        ? BookOpen
        : kind === "sentence"
          ? Quote
          : NotebookPen;
  const label =
    kind === "frame"
      ? m.study_frames()
      : kind === "word"
        ? m.study_stack_word()
        : kind === "sentence"
          ? m.study_stack_sentence()
          : m.reader_notes();
  return (
    <span className="study-stack-card-label">
      <Icon size={13} aria-hidden="true" />
      {label}
    </span>
  );
}

function CardCopy({
  card,
  compact = false,
}: {
  card: StudyCard;
  compact?: boolean;
}) {
  const kind = cardKind(card);
  if (kind === "frame") {
    return !compact && card.note ? (
      <span className="study-card-text">{card.note}</span>
    ) : null;
  }
  if (kind === "word") {
    return (
      <>
        <strong className="study-card-word" dir="auto">
          {card.text}
        </strong>
        <span className="study-card-text" dir="auto">
          {card.meaning || card.note || card.translation}
        </span>
        {!compact && card.sentence && (
          <span className="study-card-context" dir="auto">
            {card.sentence}
          </span>
        )}
        {!compact && card.sentence && card.translation && (
          <span className="study-card-translation" dir="auto">
            {card.translation}
          </span>
        )}
      </>
    );
  }
  return (
    <>
      <span className="study-card-text" dir="auto">
        {card.text || card.note}
      </span>
      {card.translation && (
        <span className="study-card-translation" dir="auto">
          {card.translation}
        </span>
      )}
      {!compact && card.text && card.note && card.note !== card.text && (
        <span className="study-card-annotation" dir="auto">
          {card.note}
        </span>
      )}
    </>
  );
}

export function StudyCardStack({
  items,
  side,
  cue,
  open,
  onToggle,
  onClose,
  onSeek,
  onImage,
}: {
  items: StudyCard[];
  side: "left" | "right";
  cue?: StudyCard;
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  onSeek: (ms: number) => void;
  onImage: (card: StudyCard) => void;
}) {
  const root = useRef<HTMLElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const contentId = useId();
  const cards = useMemo(
    () =>
      studyStackCards(items).filter((card) =>
        side === "left"
          ? card.kind === "frame" && Boolean(card.imageUrl)
          : card.kind !== "frame",
      ),
    [items, side],
  );

  useEffect(() => {
    if (!open) return;
    function dismiss(event: PointerEvent) {
      const target = event.target;
      if (!(target instanceof Node) || root.current?.contains(target)) return;
      // Inspecting a frame in the image viewer should not collapse the cards
      // behind that dialog.
      if (target instanceof Element && target.closest('[aria-modal="true"]'))
        return;
      onClose();
    }
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open, onClose]);

  if (!cards.length) return null;
  const count = String(cards.length);
  const label = open ? m.study_stack_close() : m.study_stack_open({ count });
  return (
    <aside
      className="study-card-stack"
      ref={root}
      data-open={open}
      data-side={side}
      data-study-stack={cue?.id ?? "unanchored"}
      aria-label={side === "left" ? m.study_frames() : m.study_stack_label()}
      onKeyDown={(event) => {
        if (open && event.key === "Escape" && !event.defaultPrevented) {
          event.preventDefault();
          event.stopPropagation();
          onClose();
          trigger.current?.focus({ preventScroll: true });
        }
      }}
    >
      {side === "left" ? (
        <StudyFrameDeck
          cards={cards}
          cue={cue}
          open={open}
          contentId={contentId}
          trigger={trigger}
          onToggle={onToggle}
          onSeek={onSeek}
          onImage={onImage}
        />
      ) : (
        <>
          <button
            className="study-stack-toggle"
            type="button"
            ref={trigger}
            aria-label={
              cue?.startMs === undefined
                ? label
                : `${clockTime(cue.startMs)} · ${label}`
            }
            aria-expanded={open}
            aria-controls={contentId}
            onClick={onToggle}
          >
            <span
              className="study-stack-canvas"
              aria-hidden="true"
              hidden={open}
            >
              {cards.slice(0, 3).map((card, index) => (
                <span
                  className="study-stack-layer"
                  key={card.id}
                  data-layer={index}
                  data-card-kind={cardKind(card)}
                  style={
                    {
                      "--layer": index,
                      "--turn": ["-1deg", "2deg", "-3deg"][index],
                      "--fan-turn": ["-0.5deg", "4deg", "7deg"][index],
                    } as CSSProperties
                  }
                >
                  <span className="study-stack-card-top">
                    <CardLabel card={card} />
                    {(card.startMs ?? cue?.startMs) !== undefined && (
                      <time>{clockTime(card.startMs ?? cue!.startMs!)}</time>
                    )}
                  </span>
                  {cardKind(card) === "frame" ? (
                    <img
                      className="study-stack-preview-image"
                      src={card.imageUrl}
                      alt=""
                      loading="lazy"
                    />
                  ) : (
                    <span className="study-stack-preview-copy">
                      <CardCopy card={card} compact />
                    </span>
                  )}
                </span>
              ))}
            </span>
            <span className="study-stack-control" aria-hidden="true">
              {open ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </span>
          </button>
          <div
            id={contentId}
            className="study-stack-expanded"
            hidden={!open}
            role="region"
            aria-label={m.study_stack_label()}
          >
            {cards.map((card, index) => {
              const kind = cardKind(card);
              const time = card.startMs ?? cue?.startMs;
              return (
                <div
                  className="study-stack-card"
                  key={card.id}
                  data-card-kind={kind}
                  data-study-card={card.id}
                  data-study-frame={kind === "frame" ? card.id : undefined}
                  data-study-note={kind === "frame" ? undefined : card.id}
                  style={
                    { "--card-order": Math.min(index, 4) } as CSSProperties
                  }
                >
                  <div className="study-stack-card-top">
                    <CardLabel card={card} />
                    {time !== undefined && <time>{clockTime(time)}</time>}
                  </div>
                  {kind === "frame" && (
                    <button
                      className="study-stack-image-action"
                      type="button"
                      aria-label={m.study_frame_at({
                        time: clockTime(time ?? 0),
                      })}
                      onClick={() => onImage(card)}
                    >
                      <img
                        src={card.imageUrl}
                        alt={
                          card.text ||
                          m.study_frame_at({ time: clockTime(time ?? 0) })
                        }
                        loading="lazy"
                      />
                    </button>
                  )}
                  <CardCopy card={card} />
                  {time !== undefined && (
                    <button
                      className="study-stack-replay"
                      type="button"
                      aria-label={m.study_play_at({ time: clockTime(time) })}
                      onClick={() => onSeek(time)}
                    >
                      <Play size={11} aria-hidden="true" />
                      <time>{clockTime(time)}</time>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
    </aside>
  );
}
