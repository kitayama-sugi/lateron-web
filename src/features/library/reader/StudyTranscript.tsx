import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BookPlus, Play } from "lucide-react";
import * as m from "../../../paraglide/messages.js";
import { clockTime, type StudyCard } from "./study-materials";
import { arrangeStudyTranscript } from "./study-transcript";
import { StudyCardStack } from "./StudyCardStack";

interface Props {
  cues: StudyCard[];
  notes: StudyCard[];
  frames: StudyCard[];
  words: StudyCard[];
  current: StudyCard | undefined;
  onSeek: (ms: number) => void;
  onWord: (cue: StudyCard, word: string) => void;
  onImage: (card: StudyCard) => void;
}

export const StudyTranscript = memo(function StudyTranscript({
  cues,
  notes,
  frames,
  words,
  current,
  onSeek,
  onWord,
  onImage,
}: Props) {
  const [selection, setSelection] = useState<{
    cue: StudyCard;
    word: string;
  }>();
  const [openStack, setOpenStack] = useState<string | null>(null);
  const closeStack = useCallback(() => setOpenStack(null), []);
  const list = useRef<HTMLElement>(null);
  const { rows, unanchored } = useMemo(
    () => arrangeStudyTranscript(cues, frames, words, notes),
    [cues, frames, words, notes],
  );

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
    }
    document.addEventListener("selectionchange", readSelection);
    return () => document.removeEventListener("selectionchange", readSelection);
  }, [cues]);

  return (
    <section
      className="study-transcript"
      ref={list}
      aria-label={m.reader_media_subtitles()}
    >
      <div className="study-cues">
        {!rows.length && <p className="study-empty">{m.study_no_cues()}</p>}
        {rows.map(({ cue, frames: cueFrames, notes: cueNotes }) => (
          <article
            key={cue.id}
            className="study-cue"
            data-study-cue={cue.id}
            aria-current={current?.id === cue.id ? "time" : undefined}
          >
            <div className="study-cue-main">
              {cue.startMs !== undefined && (
                <button
                  type="button"
                  className="study-time study-cue-time"
                  aria-label={m.study_play_at({ time: clockTime(cue.startMs) })}
                  onClick={() => onSeek(cue.startMs!)}
                >
                  <Play size={10} fill="currentColor" aria-hidden="true" />
                  <time>{clockTime(cue.startMs)}</time>
                </button>
              )}
              <div className="study-cue-copy">
                <p data-study-sentence={cue.id} dir="auto">
                  {cue.text}
                </p>
                {cue.translation && (
                  <p className="study-cue-translation" dir="auto">
                    {cue.translation}
                  </p>
                )}
                {selection?.cue.id === cue.id && (
                  <button
                    type="button"
                    className="study-word-action"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => onWord(cue, selection.word)}
                  >
                    <BookPlus size={14} aria-hidden="true" />
                    {m.study_save_word()}
                  </button>
                )}
              </div>
            </div>
            <StudyCardStack
              items={cueFrames}
              side="left"
              cue={cue}
              open={openStack === `frames:${cue.id}`}
              onToggle={() =>
                setOpenStack((value) =>
                  value === `frames:${cue.id}` ? null : `frames:${cue.id}`,
                )
              }
              onClose={closeStack}
              onSeek={onSeek}
              onImage={onImage}
            />
            <StudyCardStack
              items={cueNotes}
              side="right"
              cue={cue}
              open={openStack === `cards:${cue.id}`}
              onToggle={() =>
                setOpenStack((value) =>
                  value === `cards:${cue.id}` ? null : `cards:${cue.id}`,
                )
              }
              onClose={closeStack}
              onSeek={onSeek}
              onImage={onImage}
            />
          </article>
        ))}
        {(unanchored.frames.length > 0 || unanchored.notes.length > 0) && (
          <div className="study-cue study-unanchored">
            <StudyCardStack
              items={unanchored.frames}
              side="left"
              open={openStack === "frames:unanchored"}
              onToggle={() =>
                setOpenStack((value) =>
                  value === "frames:unanchored" ? null : "frames:unanchored",
                )
              }
              onClose={closeStack}
              onSeek={onSeek}
              onImage={onImage}
            />
            <StudyCardStack
              items={unanchored.notes}
              side="right"
              open={openStack === "cards:unanchored"}
              onToggle={() =>
                setOpenStack((value) =>
                  value === "cards:unanchored" ? null : "cards:unanchored",
                )
              }
              onClose={closeStack}
              onSeek={onSeek}
              onImage={onImage}
            />
          </div>
        )}
      </div>
    </section>
  );
});
