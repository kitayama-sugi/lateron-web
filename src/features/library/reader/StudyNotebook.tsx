import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { BookOpen, NotebookPen, Sparkles, X } from "lucide-react";
import * as m from "../../../paraglide/messages.js";
import { clockTime, type StudyCard } from "./study-materials";

export type StudyTab = "notes" | "words" | "summary";

export function StudyNotebook({
  tab,
  open,
  records,
  words,
  focusTime,
  onTab,
  onClose,
  onSeek,
  onImage,
  children,
}: {
  tab: StudyTab;
  open: boolean;
  records: StudyCard[];
  words: StudyCard[];
  focusTime?: number;
  onTab: (tab: StudyTab) => void;
  onClose: () => void;
  onSeek: (ms: number) => void;
  onImage: (card: StudyCard) => void;
  children: ReactNode;
}) {
  const list = useRef<HTMLDivElement>(null);
  const sorted = useMemo(
    () =>
      [...records].sort(
        (a, b) => (a.startMs ?? Infinity) - (b.startMs ?? Infinity),
      ),
    [records],
  );
  useEffect(() => {
    const box = list.current;
    if (tab !== "notes" || focusTime === undefined || !box) return;
    const row = [...box.querySelectorAll<HTMLElement>("[data-note-time]")].find(
      (node) => Number(node.dataset.noteTime) >= focusTime,
    );
    if (row)
      box.scrollTop +=
        row.getBoundingClientRect().top - box.getBoundingClientRect().top;
  }, [focusTime, tab, open, sorted]);
  useEffect(() => {
    if (!open) return;
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) onClose();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [open, onClose]);
  const tabs = [
    { id: "notes" as const, label: m.reader_notes(), icon: NotebookPen },
    { id: "words" as const, label: m.study_words(), icon: BookOpen },
    { id: "summary" as const, label: m.study_summary(), icon: Sparkles },
  ];
  const items = tab === "words" ? words : sorted;
  return (
    <section className="study-notebook" data-open={open}>
      <div className="study-tabs" aria-label={m.study_records()}>
        {tabs.map(({ id, label, icon: Icon }) => (
          <button
            type="button"
            aria-pressed={id === tab}
            className="study-tab"
            key={id}
            onClick={() => onTab(id)}
          >
            <Icon size={15} />
            {label}
          </button>
        ))}
        <button
          type="button"
          className="study-sheet-close icon-button"
          onClick={onClose}
          aria-label={m.library_close()}
        >
          <X size={17} />
        </button>
      </div>
      <div
        className="study-notebook-body"
        ref={list}
        hidden={tab === "summary"}
      >
        {items.length === 0 && (
          <p className="study-empty">
            {tab === "words" ? m.study_no_words() : m.study_no_notes()}
          </p>
        )}
        {items.map((item) => (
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
        ))}
      </div>
      <div className="study-notebook-body" hidden={tab !== "summary"}>
        {children}
      </div>
    </section>
  );
}
