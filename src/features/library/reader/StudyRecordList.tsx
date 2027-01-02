import * as m from "../../../paraglide/messages.js";
import { clockTime, type StudyCard } from "./study-materials";

export function StudyRecordList({
  items,
  onSeek,
  onImage,
}: {
  items: StudyCard[];
  onSeek: (ms: number) => void;
  onImage: (card: StudyCard) => void;
}) {
  return items.map((item) => (
    <article
      className="study-record"
      key={item.id}
      data-note-time={item.startMs}
    >
      {item.startMs !== undefined && (
        <button
          type="button"
          className="study-time"
          onClick={() => onSeek(item.startMs!)}
          aria-label={m.study_play_at({ time: clockTime(item.startMs) })}
        >
          {clockTime(item.startMs)}
        </button>
      )}
      <div className="study-record-copy">
        {item.imageUrl && (
          <button
            type="button"
            className="study-thumbnail"
            onClick={() => onImage(item)}
          >
            <img
              src={item.imageUrl}
              loading="lazy"
              alt={m.study_frame_at({ time: clockTime(item.startMs ?? 0) })}
            />
          </button>
        )}
        <strong dir="auto">
          {item.kind === "word" ? item.text : item.note || item.text}
        </strong>
        {item.meaning && <p dir="auto">{item.meaning}</p>}
        {item.sentence ? (
          <blockquote dir="auto">{item.sentence}</blockquote>
        ) : (
          item.note &&
          item.text &&
          item.note !== item.text && (
            <blockquote dir="auto">{item.text}</blockquote>
          )
        )}
        {item.translation && (
          <p className="study-record-translation" dir="auto">
            {item.translation}
          </p>
        )}
      </div>
    </article>
  ));
}
