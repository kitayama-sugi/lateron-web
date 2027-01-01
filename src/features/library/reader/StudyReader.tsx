import {
  useCallback,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import {
  Camera,
  ChevronDown,
  ChevronUp,
  GripVertical,
  NotebookPen,
  Play,
} from "lucide-react";
import * as m from "../../../paraglide/messages.js";
import { previewMedia } from "../preview/lesson";
import type { LibraryArticle, LibrarySentence } from "../types";
import { clockTime, type StudyCard } from "../whiteboard/materials";
import type { ReaderMediaIndex } from "./media";
import type { OfficialReplay } from "./ReaderOfficialVideo";
import { StudyPlayer } from "./StudyPlayer";
import { useStudyRecords } from "./study-records";
import { StudyTranscript, cueAtTime } from "./StudyTranscript";
import { StudyNotebook, type StudyTab } from "./StudyNotebook";
import {
  StudyRecordDialog,
  type StudyDraft,
  type StudyRecordInput,
} from "./StudyRecordDialog";
import { studyCompletion, StudySummary } from "./StudySummary";
import { localFrame } from "./study-frame";
import "../../../styles/reader/study.css";

interface Props {
  article: LibraryArticle;
  mediaIndex: ReaderMediaIndex;
  previewPlatform?: "youtube" | "bilibili";
  replay?: OfficialReplay;
  onReplay: (ms: number) => void;
  showBody: boolean;
  onShowBody: (show: boolean) => void;
  onSaveNote: (sentence: LibrarySentence) => Promise<void>;
  onChanged?: () => void;
  onOpenAi?: (quote: string) => void;
  onShowImage: (card: StudyCard) => void;
  children: ReactNode;
}

export function StudyReader({
  article,
  mediaIndex,
  previewPlatform,
  replay,
  onReplay,
  showBody,
  onShowBody,
  onSaveNote,
  onChanged,
  onOpenAi,
  onShowImage,
  children,
}: Props) {
  const records = useStudyRecords(
    article,
    mediaIndex,
    previewPlatform,
    onChanged,
  );
  const canonical = article.entry.canonicalUrl;
  const platform = previewPlatform ?? mediaIndex.platformId;
  const savedVideo = mediaIndex.savedVideo;
  const [source, setSource] = useState(canonical);
  const [clock, setClock] = useState<number | null>(null);
  const playbackTime = useRef<number | null>(null);
  const reportTime = useCallback((ms: number | null) => {
    playbackTime.current = ms;
    setClock(ms);
  }, []);
  const [tab, setTab] = useState<StudyTab>("notes");
  const [sheetOpen, setSheetOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [leftWidth, setLeftWidth] = useState(60);
  const [dragging, setDragging] = useState(false);
  const [draft, setDraft] = useState<StudyDraft>();
  const [focusTime, setFocusTime] = useState<number>();
  const [locateRevision, setLocateRevision] = useState(0);
  const workspace = useRef<HTMLDivElement>(null);
  const playerBox = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const sameSource = source === canonical;
  const cursor = sameSource ? (clock ?? replay?.startMs ?? null) : null;
  const currentCue = cueAtTime(records.cues, cursor);
  const notes = useMemo(
    () => [
      ...records.frames,
      ...records.notes.filter(
        (note) => !records.frames.some((frame) => frame.id === note.id),
      ),
    ],
    [records.frames, records.notes],
  );
  const closeSheet = useCallback(() => setSheetOpen(false), []);
  const selectTab = useCallback((next: StudyTab) => {
    setTab(next);
    setSheetOpen(true);
  }, []);
  const changeSource = useCallback(
    (url: string) => {
      setSource(url);
      reportTime(null);
    },
    [reportTime],
  );
  const play = useCallback(
    (ms: number, locate = true) => {
      onReplay(ms);
      reportTime(null);
      onShowBody(false);
      setSheetOpen(false);
      if (locate) setLocateRevision((value) => value + 1);
    },
    [onReplay, onShowBody, reportTime],
  );
  const playCue = useCallback((ms: number) => play(ms, false), [play]);
  function openNote(kind: "note" | "frame") {
    if (!sameSource) return;
    const local = videoRef.current;
    const ms =
      local && local.readyState >= 1
        ? Math.round(local.currentTime * 1000)
        : cursor;
    setDraft({
      kind,
      startMs: ms,
      manualTime: !local && clock === null,
      imageUrl: kind === "frame" ? localFrame(local) : undefined,
    });
  }
  async function save({ id, startMs, text, word, imageUrl }: StudyRecordInput) {
    if (!draft) return;
    const cue =
      draft.kind === "word" ? draft.cue : cueAtTime(records.cues, startMs);
    const anchor = {
      startMs,
      endMs: cue?.endMs && cue.endMs > startMs ? cue.endMs : startMs + 1,
      trackId: cue?.trackId ?? mediaIndex.subtitles?.[0]?.id ?? "",
      sourceUrl: canonical,
      translation: cue?.translation ?? "",
    };
    if (draft.kind === "word") {
      const existing = records.words.find(
        (item) =>
          item.startMs === startMs &&
          item.trackId === anchor.trackId &&
          item.text.toLocaleLowerCase() === word.toLocaleLowerCase(),
      );
      await records.addWord({
        ...anchor,
        id: existing?.id ?? "word:" + id,
        kind: "word",
        text: word,
        meaning: text,
        sentence: draft.cue.text,
      });
      selectTab("words");
    } else {
      if (draft.kind === "frame") {
        records.addFrame({
          ...anchor,
          id: "frame:" + id,
          kind: "frame",
          text: cue?.text ?? "",
          note: text,
          imageUrl,
        });
      } else {
        await onSaveNote({
          ...anchor,
          id,
          kind: "note",
          text: cue?.text || text,
          note: text,
        });
      }
      setFocusTime(startMs);
      selectTab("notes");
    }
  }
  const noteTime = useCallback(
    (ms: number) => {
      setFocusTime(ms);
      selectTab("notes");
    },
    [selectTab],
  );
  const showWord = useCallback(
    (cue: StudyCard, word: string) => {
      const match = records.words.find(
        (item) => item.text.toLocaleLowerCase() === word.toLocaleLowerCase(),
      );
      setDraft({ kind: "word", word, cue, meaning: match?.meaning });
    },
    [records.words],
  );
  const resize = (value: number) =>
    setLeftWidth(Math.max(40, Math.min(70, value)));
  return (
    <div
      ref={workspace}
      className="study-workspace"
      data-dragging={dragging}
      style={{ "--study-left": leftWidth + "%" } as CSSProperties}
    >
      <section
        className="study-reading"
        aria-label={m.reader_media_subtitles()}
      >
        <header className="study-heading">
          <div className="study-byline">
            <span className="study-platform">
              <Play size={12} fill="currentColor" aria-hidden="true" />
              {platform === "youtube" ? "YouTube" : m.study_bilibili()}
            </span>
            {article.entry.author && <span>{article.entry.author}</span>}
            {(savedVideo?.durationMs || previewPlatform) && (
              <time>{clockTime(savedVideo?.durationMs ?? 28000)}</time>
            )}
          </div>
          <h1>{article.entry.title || m.library_untitled()}</h1>
          <div className="study-views">
            <button
              type="button"
              aria-pressed={!showBody}
              onClick={() => onShowBody(false)}
            >
              {records.complete
                ? m.reader_media_subtitles()
                : m.study_fragments()}{" "}
              <small>{records.cues.length}</small>
            </button>
            <button
              type="button"
              aria-pressed={showBody}
              onClick={() => onShowBody(true)}
            >
              {m.study_body()}
            </button>
          </div>
        </header>
        <div className="study-transcript-view" hidden={showBody}>
          <StudyTranscript
            cues={records.cues}
            notes={records.notes}
            frames={records.frames}
            current={currentCue}
            locateRevision={locateRevision}
            onSeek={playCue}
            onWord={showWord}
            onNotes={noteTime}
          />
        </div>
        <div className="study-original" hidden={!showBody}>
          {children}
        </div>
      </section>
      <div
        className="study-divider"
        role="separator"
        tabIndex={0}
        aria-label={m.study_resize()}
        aria-orientation="vertical"
        aria-valuemin={40}
        aria-valuemax={70}
        aria-valuenow={Math.round(leftWidth)}
        onPointerDown={(event) => {
          event.preventDefault();
          event.currentTarget.setPointerCapture(event.pointerId);
          setDragging(true);
        }}
        onLostPointerCapture={() => setDragging(false)}
        onPointerMove={(event) => {
          if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
          const box = workspace.current!.getBoundingClientRect();
          resize((100 * (event.clientX - box.left)) / box.width);
        }}
        onDoubleClick={() => resize(60)}
        onKeyDown={(event) => {
          if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key))
            return;
          event.preventDefault();
          resize(
            event.key === "Home"
              ? 40
              : event.key === "End"
                ? 70
                : leftWidth + (event.key === "ArrowLeft" ? -2 : 2),
          );
        }}
      >
        <GripVertical size={12} aria-hidden="true" />
      </div>
      <aside className="study-side" aria-label={m.study_records()}>
        <section className="study-media" data-collapsed={collapsed}>
          <button
            type="button"
            className="study-collapse"
            aria-expanded={!collapsed}
            onClick={() => setCollapsed(!collapsed)}
          >
            <Play size={13} />
            {collapsed ? m.wb_expand() : m.wb_collapse()}
            {cursor !== null && <time>{clockTime(cursor)}</time>}
            {collapsed ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
          </button>
          <div ref={playerBox} className="study-player-box">
            <StudyPlayer
              mediaIndex={mediaIndex}
              localMedia={previewPlatform ? previewMedia : undefined}
              videoRef={videoRef}
              replay={replay}
              onTime={reportTime}
              onSourceChange={changeSource}
            />
          </div>
          {!sameSource && (
            <p className="study-source-notice" role="status">
              {m.study_other_episode()}
            </p>
          )}
          <div className="study-player-actions">
            <button
              type="button"
              className="study-action"
              disabled={!sameSource}
              onClick={() => openNote("frame")}
            >
              <Camera size={15} />
              {m.tl_frames()}
            </button>
            <button
              type="button"
              className="study-action"
              disabled={!sameSource}
              onClick={() => openNote("note")}
            >
              <NotebookPen size={15} />
              {m.study_time_note()}
            </button>
          </div>
        </section>
        {sheetOpen && (
          <button
            type="button"
            className="study-sheet-backdrop"
            aria-label={m.library_close()}
            onClick={closeSheet}
          />
        )}
        <StudyNotebook
          tab={tab}
          open={sheetOpen}
          records={notes}
          words={records.words}
          focusTime={focusTime}
          onTab={selectTab}
          onClose={closeSheet}
          onSeek={play}
          onImage={onShowImage}
        >
          <StudySummary
            article={article}
            cues={records.cues}
            chapters={records.chapters}
            answers={records.answers}
            preview={!!previewPlatform}
            onSeek={play}
            onChanged={onChanged}
            onOpenAi={onOpenAi}
          />
        </StudyNotebook>
      </aside>
      {!records.saved && (
        <p role="alert" className="study-storage-notice">
          {m.study_storage_failed()}
        </p>
      )}
      {draft && (
        <StudyRecordDialog
          draft={draft}
          player={
            sameSource
              ? (playerBox.current?.querySelector<HTMLElement>("iframe")
                  ?.parentElement ?? null)
              : null
          }
          readPlaybackTime={() => playbackTime.current}
          onSave={save}
          onClose={() => setDraft(undefined)}
          onLookup={
            draft.kind === "word" && !previewPlatform
              ? (word, signal) =>
                  studyCompletion(
                    m.study_lookup_prompt(),
                    word + "\n" + draft.cue.text,
                    signal,
                  )
              : undefined
          }
        />
      )}
    </div>
  );
}
