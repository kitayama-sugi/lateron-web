import { memo, useEffect, useMemo, useRef, useState } from "react";
import {
  BookPlus,
  Focus,
  Image as FrameIcon,
  NotebookPen,
  Play,
  Search,
} from "lucide-react";
import * as m from "../../../paraglide/messages.js";
import { clockTime, type StudyCard } from "../whiteboard/materials";

export function cueAtTime(cues: readonly StudyCard[], ms: number | null) {
  if (ms === null) return;
  let lo = 0;
  let hi = cues.length;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if ((cues[mid].startMs ?? Infinity) <= ms) lo = mid + 1;
    else hi = mid;
  }
  const cue = cues[lo - 1];
  if (cue && (cue.endMs === undefined || ms < cue.endMs)) return cue;
}

interface Props {
  cues: StudyCard[];
  notes: StudyCard[];
  frames: StudyCard[];
  current: StudyCard | undefined;
  locateRevision: number;
  onSeek: (ms: number) => void;
  onWord: (cue: StudyCard, word: string) => void;
  onNotes: (ms: number) => void;
}

export const StudyTranscript = memo(function StudyTranscript({
  cues,
  notes,
  frames,
  current,
  locateRevision,
  onSeek,
  onWord,
  onNotes,
}: Props) {
  const [mode, setMode] = useState("both");
  const [query, setQuery] = useState("");
  const [follow, setFollow] = useState(true);
  const [selection, setSelection] = useState<{
    cue: StudyCard;
    word: string;
  }>();
  const list = useRef<HTMLDivElement>(null);
  const active = useRef<HTMLElement>(null);
  useEffect(() => {
    if (locateRevision) {
      setQuery("");
      setFollow(true);
    }
  }, [locateRevision]);
  const hasTranslation = cues.some((cue) => cue.translation);
  const needle = query.trim().toLocaleLowerCase();
  const visible = useMemo(
    () =>
      cues.filter(
        (cue) =>
          !needle ||
          [cue.text, cue.translation].some((text) =>
            text?.toLocaleLowerCase().includes(needle),
          ),
      ),
    [cues, needle],
  );
  const markers = useMemo(() => {
    const byCue = new Map<string, { frames: number; notes: number }>();
    const mark = (card: StudyCard, kind: "frames" | "notes") => {
      const cue = cueAtTime(cues, card.startMs ?? null);
      if (!cue) return;
      const counts = byCue.get(cue.id) ?? { frames: 0, notes: 0 };
      counts[kind]++;
      byCue.set(cue.id, counts);
    };
    frames.forEach((card) => mark(card, "frames"));
    notes.forEach((card) => mark(card, "notes"));
    return byCue;
  }, [cues, frames, notes]);

  useEffect(() => {
    const box = list.current;
    const row = active.current;
    if (!box || !row || !follow || needle || !box.clientHeight) return;
    const top =
      row.getBoundingClientRect().top - box.getBoundingClientRect().top;
    if (top < 0 || top + row.offsetHeight > box.clientHeight)
      box.scrollTop += top - box.clientHeight * 0.3;
  }, [current?.id, follow, needle, mode, locateRevision]);

  useEffect(() => {
    function readSelection() {
      const range = window.getSelection();
      const word = range?.toString().trim();
      const source = range?.anchorNode?.parentElement?.closest<HTMLElement>(
        "[data-study-sentence]",
      );
      if (
        !word ||
        !source ||
        !list.current?.contains(source) ||
        !source.contains(range?.focusNode ?? null)
      ) {
        setSelection(undefined);
        return;
      }
      const cue = cues.find((item) => item.id === source.dataset.studySentence);
      setSelection(cue ? { cue, word } : undefined);
      setFollow(false);
    }
    document.addEventListener("selectionchange", readSelection);
    return () => document.removeEventListener("selectionchange", readSelection);
  }, [cues]);

  return (
    <div className="study-transcript">
      <div className="study-filters">
        <label className="study-search">
          <Search size={15} aria-hidden="true" />
          <input
            type="search"
            aria-label={m.study_search()}
            placeholder={m.study_search()}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <select
          aria-label={m.study_language_mode()}
          value={hasTranslation ? mode : "original"}
          onChange={(event) => setMode(event.target.value)}
        >
          {hasTranslation && (
            <option value="both">{m.study_bilingual()}</option>
          )}
          <option value="original">{m.study_original()}</option>
          {hasTranslation && (
            <option value="translated">{m.study_translation()}</option>
          )}
        </select>
        {!follow && current && (
          <button
            type="button"
            className="study-follow"
            title={m.study_follow()}
            aria-label={m.study_follow()}
            onClick={() => {
              setQuery("");
              setFollow(true);
            }}
          >
            <Focus size={16} />
            <span>{m.study_follow()}</span>
          </button>
        )}
      </div>
      <div
        className="study-cues"
        ref={list}
        tabIndex={0}
        aria-label={m.reader_media_subtitles()}
        onWheel={() => setFollow(false)}
        onTouchMove={() => setFollow(false)}
        onPointerDown={(event) => {
          if (event.target === event.currentTarget) setFollow(false);
        }}
        onKeyDown={(event) => {
          if (
            [
              "ArrowUp",
              "ArrowDown",
              "Home",
              "End",
              "PageUp",
              "PageDown",
              " ",
            ].includes(event.key)
          )
            setFollow(false);
        }}
      >
        {!visible.length && (
          <p className="study-empty">
            {needle ? m.study_no_results() : m.wb_no_cues()}
          </p>
        )}
        {visible.map((cue) => {
          const here = current?.id === cue.id;
          const counts = markers.get(cue.id);
          return (
            <article
              key={cue.id}
              className="study-cue"
              ref={here ? active : undefined}
              aria-current={here ? "time" : undefined}
            >
              <button
                type="button"
                className="study-time"
                aria-label={m.wb_play_at({ time: clockTime(cue.startMs!) })}
                onClick={() => onSeek(cue.startMs!)}
              >
                <Play size={10} fill="currentColor" />
                {clockTime(cue.startMs!)}
              </button>
              <div className="study-cue-copy">
                {(mode !== "translated" || !hasTranslation) && (
                  <p data-study-sentence={cue.id} dir="auto">
                    {cue.text}
                  </p>
                )}
                {hasTranslation &&
                  mode !== "original" &&
                  (cue.translation ? (
                    <p
                      className={mode === "both" ? "study-cue-translation" : ""}
                      dir="auto"
                    >
                      {cue.translation}
                    </p>
                  ) : (
                    mode === "translated" && (
                      <p className="study-cue-translation">
                        {m.tl_no_translation()}
                      </p>
                    )
                  ))}
                {counts && (
                  <button
                    type="button"
                    className="study-markers"
                    onClick={() => onNotes(cue.startMs!)}
                    aria-label={m.study_cue_records({
                      notes: String(counts.notes),
                      frames: String(counts.frames),
                    })}
                  >
                    {counts.notes > 0 && (
                      <>
                        <NotebookPen size={12} />
                        {counts.notes}
                      </>
                    )}
                    {counts.frames > 0 && (
                      <>
                        <FrameIcon size={12} />
                        {counts.frames}
                      </>
                    )}
                  </button>
                )}
                {selection?.cue.id === cue.id && (
                  <button
                    type="button"
                    className="study-word-action"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => onWord(cue, selection.word)}
                  >
                    <BookPlus size={14} />
                    {m.study_save_word()}
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
});
