import { useEffect, useRef, useState } from "react";
import { Camera, X } from "lucide-react";
import { errorMessage } from "../../../lib/api";
import * as m from "../../../paraglide/messages.js";
import { generateUuid } from "../api";
import { useModalFocus } from "../useModalFocus";
import { clockTime, type StudyCard } from "./study-materials";
import { canCapturePlayer, capturePlayer, uploadedFrame } from "./study-frame";

export type StudyDraft =
  | { kind: "word"; cue: StudyCard; word: string; meaning?: string }
  | {
      kind: "note" | "frame";
      startMs: number | null;
      imageUrl?: string;
      manualTime: boolean;
    };
export interface StudyRecordInput {
  id: string;
  startMs: number;
  text: string;
  word: string;
  imageUrl: string;
}
export function parseStudyTime(value: string) {
  const clock = value.trim().replaceAll("：", ":");
  if (!/^(?:\d+:)?(?:\d+:)?\d+(?:\.\d{1,3})?$/.test(clock)) return;
  const parts = clock.split(":").map(Number);
  if (parts.slice(1).some((part) => part >= 60)) return;
  const ms = Math.round(parts.reduce((sum, part) => sum * 60 + part, 0) * 1000);
  return Number.isSafeInteger(ms) ? ms : undefined;
}
function timeValue(ms: number | null) {
  if (ms === null) return "";
  return (
    clockTime(ms) + (ms % 1000 ? "." + String(ms % 1000).padStart(3, "0") : "")
  );
}

export function StudyRecordDialog({
  draft,
  player,
  readPlaybackTime,
  onSave,
  onClose,
  onLookup,
}: {
  draft: StudyDraft;
  player: HTMLElement | null;
  readPlaybackTime: () => number | null;
  onSave: (data: StudyRecordInput) => Promise<void>;
  onClose: () => void;
  onLookup?: (word: string, signal: AbortSignal) => Promise<string>;
}) {
  const [id] = useState(generateUuid);
  const [time, setTime] = useState(() =>
    timeValue(draft.kind === "word" ? (draft.cue.startMs ?? 0) : draft.startMs),
  );
  const [word, setWord] = useState(draft.kind === "word" ? draft.word : "");
  const [text, setText] = useState(
    draft.kind === "word" ? (draft.meaning ?? "") : "",
  );
  const [image, setImage] = useState(
    draft.kind === "frame" ? (draft.imageUrl ?? "") : "",
  );
  const [busy, setBusy] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [error, setError] = useState("");
  const alive = useRef(true);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      controller.current?.abort();
    };
  }, []);
  const dialog = useModalFocus<HTMLFormElement>(() => {
    if (!busy) onClose();
  });
  const title =
    draft.kind === "word"
      ? m.study_save_word()
      : draft.kind === "frame"
        ? m.study_frame()
        : m.study_timestamp();
  const ms = parseStudyTime(time);
  async function run(action: () => Promise<void>, fallback?: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (cause) {
      if (alive.current) setError(fallback ?? errorMessage(cause));
    } finally {
      if (alive.current) setBusy(false);
    }
  }
  return (
    <div
      className="composer-backdrop study-dialog-backdrop"
      style={capturing ? { opacity: 0, pointerEvents: "none" } : undefined}
    >
      <form
        className="composer study-dialog"
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        onSubmit={(event) => {
          event.preventDefault();
          if (ms === undefined) return;
          void run(async () => {
            await onSave({
              id,
              startMs: ms,
              text: text.trim(),
              word: word.trim(),
              imageUrl: image,
            });
            onClose();
          });
        }}
      >
        <header className="composer-head">
          <strong>{title}</strong>
          <button
            type="button"
            className="icon-button"
            aria-label={m.library_close()}
            onClick={onClose}
            disabled={busy}
          >
            <X size={16} />
          </button>
        </header>
        {draft.kind === "word" ? (
          <>
            <p className="study-context" dir="auto">
              <small>{time}</small> {draft.cue.text}
            </p>
            <label>
              {m.study_word()}
              <input
                data-initial-focus
                type="text"
                value={word}
                maxLength={200}
                required
                onChange={(event) => setWord(event.target.value)}
                disabled={busy}
              />
            </label>
            {onLookup && (
              <button
                type="button"
                className="study-text-action"
                disabled={busy || !word.trim()}
                onClick={() =>
                  void run(async () => {
                    controller.current = new AbortController();
                    const result = await onLookup(
                      word.trim(),
                      controller.current.signal,
                    );
                    if (alive.current) setText(result.slice(0, 2000));
                  })
                }
              >
                {m.study_lookup()}
              </button>
            )}
          </>
        ) : (
          <label>
            {m.study_at_time()}
            <input
              value={time}
              placeholder="02:18"
              required
              aria-invalid={!!time && ms === undefined}
              onChange={(event) => setTime(event.target.value)}
              disabled={busy}
            />
          </label>
        )}
        {draft.kind !== "word" && draft.manualTime && (
          <p className="study-context">{m.study_manual_time()}</p>
        )}
        {draft.kind === "frame" && (
          <div className="study-frame-input">
            {image && <img src={image} alt={m.study_frame()} />}
            {player && canCapturePlayer() && !image && (
              <button
                type="button"
                className="cta-secondary"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    controller.current = new AbortController();
                    setCapturing(true);
                    try {
                      const url = await capturePlayer(
                        player,
                        controller.current.signal,
                      );
                      if (alive.current) {
                        setImage(url);
                        const capturedAt = readPlaybackTime();
                        if (capturedAt !== null) setTime(timeValue(capturedAt));
                      }
                    } finally {
                      if (alive.current) setCapturing(false);
                    }
                  }, m.study_capture_failed())
                }
              >
                <Camera size={15} />
                {m.study_capture_tab()}
              </button>
            )}
            <label>
              {m.study_choose_image()}
              <input
                type="file"
                accept="image/*"
                disabled={busy}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file)
                    void run(async () => {
                      const result = await uploadedFrame(file);
                      if (alive.current) setImage(result);
                    }, m.study_image_failed());
                }}
              />
            </label>
          </div>
        )}
        <label>
          {draft.kind === "word" ? m.study_meaning() : m.reader_notes()}
          <textarea
            data-initial-focus={
              draft.kind === "note" && ms !== undefined ? true : undefined
            }
            value={text}
            maxLength={draft.kind === "word" ? 2000 : 12000}
            disabled={busy}
            onChange={(event) => setText(event.target.value)}
          />
        </label>
        {error && (
          <p className="form-notice" role="alert">
            {error}
          </p>
        )}
        <div className="composer-actions">
          <button
            type="button"
            className="cta-secondary"
            onClick={onClose}
            disabled={busy}
          >
            {m.library_cancel()}
          </button>
          <button
            type="submit"
            className="cta-primary"
            disabled={
              busy ||
              ms === undefined ||
              (draft.kind === "word"
                ? !word.trim() || word.trim().length > 200
                : draft.kind === "frame"
                  ? !image
                  : !text.trim())
            }
          >
            {m.library_save()}
          </button>
        </div>
      </form>
    </div>
  );
}
