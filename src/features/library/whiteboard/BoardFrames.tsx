import { Check, Clapperboard, Maximize2, Play, Plus, X } from "lucide-react";
import { useEffect, useState, type DragEvent } from "react";
import * as m from "../../../paraglide/messages.js";
import { clockTime, type StudyCard } from "./materials";
import "./board-frames.css";

function FrameImage({ card }: { card: StudyCard }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [card.imageUrl]);
  return failed ? (
    <div className="wb-frame-image-error">
      <Clapperboard size={22} />
      <span>{m.wb_image_failed()}</span>
    </div>
  ) : (
    <img
      src={card.imageUrl}
      alt={`${m.wb_frame()} · ${clockTime(card.startMs!)}`}
      loading="lazy"
      decoding="async"
      draggable={false}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}

export function BoardFrames({
  frames,
  visible,
  demo,
  close,
  create,
  place,
  placeAll,
  focus,
  replay,
  canReplay,
  drag,
  endDrag,
}: {
  frames: StudyCard[];
  visible: Set<string>;
  demo: boolean;
  close: () => void;
  create: () => void;
  place: (card: StudyCard) => void;
  placeAll: () => void;
  focus: () => void;
  replay: (card: StudyCard) => void;
  canReplay: (card: StudyCard) => boolean;
  drag: (event: DragEvent, card: StudyCard) => void;
  endDrag: () => void;
}) {
  const missing = frames.some((card) => !visible.has(card.id));
  return (
    <section
      className="wb-frame-strip nodrag nopan nowheel"
      aria-label={m.wb_frames()}
    >
      <header className="wb-frame-strip-head">
        <div className="wb-frame-strip-title">
          <Clapperboard size={17} />
          <h2>{m.wb_frames()}</h2>
          <span>{frames.length}</span>
        </div>
        <div className="wb-frame-strip-actions">
          <button type="button" onClick={create} title={m.wb_frame_new()}>
            <Plus size={14} />
            <span>{m.wb_frame_new()}</span>
          </button>
          {!!frames.length && (
            <button type="button" onClick={missing ? placeAll : focus}>
              {missing ? <Plus size={14} /> : <Maximize2 size={14} />}
              <span>
                {missing ? m.wb_frames_add_all() : m.wb_frames_focus()}
              </span>
            </button>
          )}
          <button
            type="button"
            className="wb-icon"
            aria-label={m.wb_close_panel()}
            onClick={close}
          >
            <X size={16} />
          </button>
        </div>
      </header>
      <p className="wb-frame-strip-hint">{m.wb_frames_hint()}</p>
      {frames.length ? (
        <div className="wb-frame-strip-items">
          {frames.map((card) => {
            const added = visible.has(card.id);
            return (
              <article
                className="wb-frame-preview"
                data-frame-id={card.id}
                key={card.id}
                draggable={!added}
                onDragStart={(event) => drag(event, card)}
                onDragEnd={endDrag}
              >
                <FrameImage card={card} />
                <div className="wb-frame-preview-meta">
                  <button
                    type="button"
                    className="wb-frame-replay"
                    disabled={!canReplay(card)}
                    aria-label={m.wb_play_at({
                      time: clockTime(card.startMs!),
                    })}
                    onClick={() => replay(card)}
                  >
                    <Play size={12} />
                    {clockTime(card.startMs!)}
                  </button>
                  <button
                    type="button"
                    className="wb-icon"
                    disabled={added}
                    aria-label={added ? m.wb_on_board() : m.wb_add_to_board()}
                    onClick={() => place(card)}
                  >
                    {added ? <Check size={14} /> : <Plus size={14} />}
                  </button>
                </div>
                {card.text && <p>{card.text}</p>}
                {card.translation && (
                  <p className="wb-translation">{card.translation}</p>
                )}
              </article>
            );
          })}
        </div>
      ) : (
        <p className="wb-frame-empty">{m.wb_frames_empty()}</p>
      )}
      <p className="wb-frame-strip-boundary">
        {demo ? m.wb_frames_demo() : m.wb_frames_boundary()}
      </p>
    </section>
  );
}
