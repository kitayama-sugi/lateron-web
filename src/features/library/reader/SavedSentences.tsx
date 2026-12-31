import { useState } from "react";
import * as m from "../../../paraglide/messages.js";
import { writeLibraryOperation } from "../api";
import { formatSentenceTime, sentencePlaybackUrl } from "../sentences";
import type { LibrarySentence } from "../types";
import type { WriteReaderEdit } from "./edits";

interface Props {
  onReplay?: (sentence: LibrarySentence) => void;
  entry: string;
  sentences: LibrarySentence[];
  writeEdit?: WriteReaderEdit;
  busy: boolean;
  performWrite: (operation: () => Promise<unknown>) => Promise<boolean>;
}

export function SavedSentences({
  entry,
  sentences,
  writeEdit = writeLibraryOperation,
  busy,
  performWrite,
  onReplay,
}: Props) {
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");

  async function saveNote(sentence: LibrarySentence) {
    if (
      await performWrite(() =>
        writeEdit(entry, {
          type: "sentencePut",
          ...sentence,
          note: draft,
        }),
      )
    ) {
      setEditing(null);
    }
  }

  return (
    <section className="reader-sentences" data-reader-selection-ui>
      <h2>{m.reader_sentences()}</h2>
      <ul>
        {sentences.map((sentence) => {
          const playback = sentencePlaybackUrl(
            sentence.sourceUrl,
            sentence.startMs,
          );
          return (
            <li key={sentence.id}>
              <small>
                {formatSentenceTime(sentence.startMs)} –{" "}
                {formatSentenceTime(sentence.endMs)}
              </small>
              <p>{sentence.text}</p>
              {sentence.translation && <p>{sentence.translation}</p>}
              {editing === sentence.id ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void saveNote(sentence);
                  }}
                >
                  <textarea
                    autoFocus
                    aria-label={m.reader_sentence_note()}
                    value={draft}
                    disabled={busy}
                    onChange={(e) => setDraft(e.target.value)}
                  />
                  <button className="cta-secondary" disabled={busy}>
                    {m.library_save()}
                  </button>
                  <button
                    type="button"
                    className="cta-secondary"
                    disabled={busy}
                    onClick={() => setEditing(null)}
                  >
                    {m.library_cancel()}
                  </button>
                </form>
              ) : (
                <>
                  {sentence.note && (
                    <p>
                      {m.reader_sentence_note()} · {sentence.note}
                    </p>
                  )}
                  <div className="reader-sentence-actions">
                    {onReplay ? (
                      <button
                        type="button"
                        className="cta-secondary"
                        onClick={() => onReplay(sentence)}
                      >
                        {m.reader_sentence_replay()}
                      </button>
                    ) : (
                      playback && (
                        <a
                          href={playback}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {m.reader_sentence_replay()}
                        </a>
                      )
                    )}
                    <button
                      type="button"
                      className="cta-secondary"
                      disabled={busy}
                      onClick={() => {
                        setDraft(sentence.note);
                        setEditing(sentence.id);
                      }}
                    >
                      {m.reader_sentence_edit_note()}
                    </button>
                    <button
                      type="button"
                      className="cta-secondary"
                      disabled={busy}
                      onClick={() =>
                        void performWrite(() =>
                          writeEdit(entry, {
                            type: "sentenceDelete",
                            id: sentence.id,
                          }),
                        )
                      }
                    >
                      {m.library_delete()}
                    </button>
                  </div>
                </>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
