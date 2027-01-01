import { useEffect, useRef, useState } from "react";
import { Sparkles } from "lucide-react";
import * as m from "../../../paraglide/messages.js";
import { errorMessage } from "../../../lib/api";
import { generateUuid, writeLibraryOperation } from "../api";
import type { LibraryArticle } from "../types";
import {
  cardContext,
  clockTime,
  type StudyCard,
} from "../whiteboard/materials";
import { parseStudyTime } from "./StudyRecordDialog";

export async function studyCompletion(
  prompt: string,
  material: string,
  signal: AbortSignal,
) {
  const { isAiConfigReady, readAiConfig } = await import("../ai/config");
  const config = readAiConfig();
  if (!isAiConfigReady(config))
    throw new Error(m.reader_ai_config_in_settings());
  const { streamAiCompletion } = await import("../ai/completion");
  signal.throwIfAborted();
  const { content } = await streamAiCompletion({
    config,
    signal,
    systemPrompt: [config.systemPrompt, prompt].filter(Boolean).join("\n"),
    messages: [{ role: "user", content: material }],
    onDelta: () => {},
  });
  signal.throwIfAborted();
  if (!content.trim()) throw new Error(m.wb_empty_answer());
  return content.trim();
}

const timeCodes = /(\b(?:\d{1,3}:)?\d{1,3}:[0-5]\d\b)/g;

function TimedText({
  text,
  onSeek,
}: {
  text: string;
  onSeek: (ms: number) => void;
}) {
  return (
    <p className="study-answer">
      {text.split(timeCodes).map((part, i) => {
        const ms = i % 2 ? parseStudyTime(part) : undefined;
        return ms === undefined ? (
          part
        ) : (
          <button key={i} type="button" onClick={() => onSeek(ms)}>
            {part}
          </button>
        );
      })}
    </p>
  );
}

export function StudySummary({
  article,
  cues,
  chapters,
  answers,
  preview,
  onSeek,
  onChanged,
  onOpenAi,
}: {
  article: LibraryArticle;
  cues: StudyCard[];
  chapters: StudyCard[];
  answers: StudyCard[];
  preview: boolean;
  onSeek: (ms: number) => void;
  onChanged?: () => void;
  onOpenAi?: (quote: string) => void;
}) {
  const [generated, setGenerated] = useState<StudyCard>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  const saved = generated
    ? [generated, ...answers.filter((item) => item.id !== generated.id)]
    : answers;
  async function summarize() {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError("");
    try {
      // Sample across the entire transcript, keeping the original cue times.
      const stride = Math.max(1, Math.ceil(cues.length / 100));
      const excerpts = cues.filter(
        (_, index) => index % stride === 0 || index === cues.length - 1,
      );
      const timed = [...chapters, ...excerpts].map((card) =>
        cardContext(card).slice(0, 220),
      );
      const title = m.study_summary();
      const answer = preview
        ? m.study_sample_summary()
        : await studyCompletion(
            m.study_summary_prompt(),
            [article.entry.title, article.entry.summary, ...timed].join("\n"),
            controller.signal,
          );
      const id = generateUuid();
      controller.signal.throwIfAborted();
      if (!preview) {
        const cited = new Set(
          [...answer.matchAll(timeCodes)].map((match) =>
            parseStudyTime(match[0]),
          ),
        );
        const sources = excerpts
          .filter(
            (cue) =>
              cue.startMs !== undefined &&
              cited.has(Math.floor(cue.startMs / 1000) * 1000),
          )
          .slice(0, 8)
          .map((cue) => ({ quote: cue.text.slice(0, 4000) }));
        await writeLibraryOperation(article.entry.id, {
          type: "qaPut",
          conversation: "video-study",
          round: id,
          bodyKey: article.content.bodyKey,
          question: title,
          answer,
          sources,
        });
        controller.signal.throwIfAborted();
        onChanged?.();
      }
      setGenerated({
        id: "answer:" + id,
        kind: "answer",
        text: preview ? m.wb_example_answer() : title,
        note: answer,
      });
    } catch (cause) {
      if (!controller.signal.aborted) setError(errorMessage(cause));
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  return (
    <div className="study-summary">
      <div className="study-summary-actions">
        <button
          type="button"
          className="study-action"
          disabled={
            busy || !(cues.length || chapters.length || article.entry.summary)
          }
          onClick={() => void summarize()}
        >
          <Sparkles size={15} />
          {busy
            ? m.wb_thinking()
            : preview
              ? m.wb_show_example()
              : m.study_generate_summary()}
        </button>
        {onOpenAi && (
          <button
            type="button"
            className="study-text-action"
            onClick={() => onOpenAi(saved[0]?.note ?? article.entry.summary)}
          >
            {m.reader_translate_ask_ai()}
          </button>
        )}
      </div>
      {error && (
        <p className="form-notice" role="alert">
          {error}
        </p>
      )}
      {saved.map((answer) => (
        <section key={answer.id}>
          <h3>{answer.text}</h3>
          <TimedText text={answer.note ?? ""} onSeek={onSeek} />
        </section>
      ))}
      {!saved.length && article.entry.summary && (
        <section>
          <h3>{m.reader_info_summary()}</h3>
          <p>{article.entry.summary}</p>
        </section>
      )}
      {chapters.some((c) => c.startMs !== undefined) && (
        <section>
          <h3>{m.tl_chapters()}</h3>
          {chapters
            .filter((c) => c.startMs !== undefined)
            .map((c) => (
              <button
                type="button"
                className="study-chapter"
                key={c.id}
                onClick={() => onSeek(c.startMs!)}
              >
                <time>{clockTime(c.startMs!)}</time>
                {c.text}
              </button>
            ))}
        </section>
      )}
    </div>
  );
}
