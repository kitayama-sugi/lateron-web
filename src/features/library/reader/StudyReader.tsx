import {
  useCallback,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import * as m from "../../../paraglide/messages.js";
import { previewMedia } from "../preview/lesson";
import type { LibraryArticle } from "../types";
import type { StudyCard } from "./study-materials";
import type { ReaderMediaIndex } from "./media";
import type { OfficialReplay } from "./ReaderOfficialVideo";
import { StudyPlayerDock } from "./StudyPlayerDock";
import { useStudyRecords } from "./study-records";
import { StudyTranscript } from "./StudyTranscript";
import { cueAtTime } from "./study-transcript";
import {
  StudyRecordDialog,
  type StudyDraft,
  type StudyRecordInput,
} from "./StudyRecordDialog";
import { studyCompletion, StudySummary } from "./StudySummary";
import { studyExtraBlocks } from "./study-reading";
import type { ReaderMarkdownBlock } from "./markdown";
import "../../../styles/reader/study.css";

interface Props {
  article: LibraryArticle;
  mediaIndex: ReaderMediaIndex;
  previewPlatform?: "youtube" | "bilibili";
  replay?: OfficialReplay;
  onReplay: (ms: number) => void;
  header: (summary: ReactNode) => ReactNode;
  scrollRoot: RefObject<HTMLDivElement | null>;
  blocks: readonly ReaderMarkdownBlock[];
  onChanged?: () => void;
  onShowImage: (card: StudyCard) => void;
  children: (blocks: readonly ReaderMarkdownBlock[]) => ReactNode;
}

export function StudyReader({
  article,
  mediaIndex,
  previewPlatform,
  replay,
  onReplay,
  header,
  scrollRoot,
  blocks,
  onChanged,
  onShowImage,
  children,
}: Props) {
  const records = useStudyRecords(
    article,
    mediaIndex,
    previewPlatform,
    onChanged,
  );
  const extraBlocks = useMemo(
    () => studyExtraBlocks(blocks, records.cues),
    [blocks, records.cues],
  );
  const canonical = article.entry.canonicalUrl;
  const [source, setSource] = useState(canonical);
  const [clock, setClock] = useState<number | null>(null);
  const reportTime = useCallback((ms: number | null) => {
    setClock(ms);
  }, []);
  const [draft, setDraft] = useState<StudyDraft>();
  const videoRef = useRef<HTMLVideoElement>(null);
  const sameSource = source === canonical;
  const cursor = sameSource ? (clock ?? replay?.startMs ?? null) : null;
  const currentCue = cueAtTime(records.cues, cursor);
  const changeSource = useCallback(
    (url: string) => {
      setSource(url);
      reportTime(null);
    },
    [reportTime],
  );
  const play = useCallback(
    (ms: number) => {
      onReplay(ms);
      reportTime(null);
    },
    [onReplay, reportTime],
  );
  async function save({ id, startMs, text, word }: StudyRecordInput) {
    if (draft?.kind !== "word") return;
    const cue = draft.cue;
    const anchor = {
      startMs,
      endMs: cue.endMs && cue.endMs > startMs ? cue.endMs : startMs + 1,
      trackId: cue.trackId ?? mediaIndex.subtitles?.[0]?.id ?? "",
      sourceUrl: canonical,
      translation: cue.translation ?? "",
    };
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
      sentence: cue.text,
    });
  }
  const showWord = useCallback(
    (cue: StudyCard, word: string) => {
      const match = records.words.find(
        (item) => item.text.toLocaleLowerCase() === word.toLocaleLowerCase(),
      );
      setDraft({ kind: "word", word, cue, meaning: match?.meaning });
    },
    [records.words],
  );
  return (
    <div
      ref={scrollRoot}
      className={`study-workspace study-document${previewPlatform ? " is-preview" : ""}`}
    >
      <div className="study-page">
        {header(<StudySummary article={article} />)}
        <StudyPlayerDock
          scrollRoot={scrollRoot}
          mediaIndex={mediaIndex}
          localMedia={previewPlatform ? previewMedia : undefined}
          videoRef={videoRef}
          replay={replay}
          onTime={reportTime}
          onSourceChange={changeSource}
        />
        {!sameSource && (
          <p className="study-source-notice" role="status">
            {m.study_other_episode()}
          </p>
        )}

        <StudyTranscript
          cues={records.cues}
          notes={records.notes}
          frames={records.frames}
          words={records.words}
          current={currentCue}
          onSeek={play}
          onWord={showWord}
          onImage={onShowImage}
        />
        {children(extraBlocks)}
      </div>
      {!records.saved && (
        <p role="alert" className="study-storage-notice">
          {m.study_storage_failed()}
        </p>
      )}
      {draft && (
        <StudyRecordDialog
          draft={draft}
          player={null}
          readPlaybackTime={() => null}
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
