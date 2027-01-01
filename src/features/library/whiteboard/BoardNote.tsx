import { useLayoutEffect, useState } from "react";
import * as m from "../../../paraglide/messages.js";

/** Keep the caret stable while canvas node data catches up with local edits. */
export function BoardNote({ text, onChange }: { text: string; onChange: (text: string) => void }) {
  const [draft, setDraft] = useState(text);
  useLayoutEffect(() => setDraft(text), [text]);
  return (
    <textarea
      className="wb-note-input nodrag nopan"
      aria-label={m.wb_note()}
      placeholder={m.wb_note_hint()}
      value={draft}
      rows={Math.max(2, Math.min(8, draft.split("\n").reduce((rows, line) => rows + Math.max(1, Math.ceil(line.length / 24)), 0)))}
      onChange={(event) => { setDraft(event.target.value); onChange(event.target.value); }}
    />
  );
}
