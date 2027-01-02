import type { CSSProperties, RefObject } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import * as m from "../../../paraglide/messages.js";
import { clockTime, type StudyCard } from "./study-materials";

function FrameImage({
  card,
  time,
  onOpen,
  onSeek,
  expandLabel,
}: {
  card: StudyCard;
  time: number | undefined;
  onOpen: () => void;
  onSeek: (ms: number) => void;
  expandLabel?: string;
}) {
  return (
    <div className="study-frame-image">
      <button
        className="study-frame-image-action"
        type="button"
        aria-label={
          expandLabel ?? m.study_frame_at({ time: clockTime(time ?? 0) })
        }
        onClick={onOpen}
      >
        <img
          src={card.imageUrl}
          alt={card.text || m.study_frame_at({ time: clockTime(time ?? 0) })}
          loading="lazy"
        />
      </button>
      {time !== undefined && (
        <button
          type="button"
          className="study-frame-time"
          aria-label={m.study_play_at({ time: clockTime(time) })}
          onClick={(event) => {
            event.stopPropagation();
            onSeek(time);
          }}
        >
          <time>{clockTime(time)}</time>
        </button>
      )}
    </div>
  );
}

export function StudyFrameDeck({
  cards,
  cue,
  open,
  contentId,
  trigger,
  onToggle,
  onSeek,
  onImage,
}: {
  cards: StudyCard[];
  cue?: StudyCard;
  open: boolean;
  contentId: string;
  trigger: RefObject<HTMLButtonElement | null>;
  onToggle: () => void;
  onSeek: (ms: number) => void;
  onImage: (card: StudyCard) => void;
}) {
  const expandLabel = m.study_stack_open({ count: String(cards.length) });
  return (
    <div className="study-frame-stack">
      {(cards.length > 1 || open) && (
        <button
          type="button"
          ref={trigger}
          className="study-frame-toggle"
          aria-label={open ? m.study_stack_close() : expandLabel}
          aria-expanded={open}
          aria-controls={contentId}
          onClick={onToggle}
        >
          {open ? (
            <ChevronUp size={15} aria-hidden="true" />
          ) : (
            <ChevronDown size={15} aria-hidden="true" />
          )}
        </button>
      )}
      <div className="study-frame-deck" hidden={open}>
        {cards.slice(0, 3).map((card, index) => (
          <div
            className="study-frame-layer"
            key={card.id}
            data-layer={index}
            aria-hidden={index > 0 ? true : undefined}
            inert={index > 0}
            style={
              {
                "--layer": index,
                "--turn": ["0deg", "2deg", "-2deg"][index],
                "--fan-turn": ["-0.5deg", "4deg", "6deg"][index],
              } as CSSProperties
            }
          >
            <FrameImage
              card={card}
              time={card.startMs ?? cue?.startMs}
              onSeek={onSeek}
              expandLabel={cards.length > 1 ? expandLabel : undefined}
              onOpen={cards.length > 1 ? onToggle : () => onImage(card)}
            />
          </div>
        ))}
      </div>
      <div
        id={contentId}
        className="study-frames-expanded"
        hidden={!open}
        role="region"
        aria-label={m.study_frames()}
      >
        {cards.map((card, index) => (
          <div
            className="study-frame"
            key={card.id}
            data-study-card={card.id}
            data-study-frame={card.id}
            style={{ "--card-order": Math.min(index, 4) } as CSSProperties}
          >
            <FrameImage
              card={card}
              time={card.startMs ?? cue?.startMs}
              onSeek={onSeek}
              onOpen={() => onImage(card)}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
