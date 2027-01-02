import {
  createFileRoute,
  useHydrated,
  useNavigate,
} from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { ReadingEntry } from "../features/library/ReadingEntry";
import {
  createPreviewArticle,
  type PreviewExample,
} from "../features/library/preview/lesson";
import {
  applyPreviewEdit,
  previewNotesKey,
  readPreviewNotes,
  savePreviewNotes,
} from "../features/library/preview/notes";
import type { WriteReaderEdit } from "../features/library/reader/edits";
import { ReaderLoadingSkeleton } from "../features/library/reader/ReaderLoadingSkeleton";
import * as m from "../paraglide/messages.js";

type PreviewSearch = { example?: PreviewExample };
export const Route = createFileRoute("/preview")({
  validateSearch: (search: Record<string, unknown>): PreviewSearch => ({
    example:
      search.example === "bilibili" || search.example === "youtube"
        ? search.example
        : undefined,
  }),
  head: () => ({ meta: [{ title: m.preview_title() }] }),
  component: PreviewRoute,
});

function PreviewRoute() {
  const { example = "youtube" } = Route.useSearch();
  const hydrated = useHydrated();
  return hydrated ? (
    <PreviewEntry key={example} example={example} />
  ) : (
    <ReaderLoadingSkeleton />
  );
}

function PreviewEntry({ example }: { example: PreviewExample }) {
  const navigate = useNavigate();
  const [base] = useState(() => {
    const source = new URL(window.location.href);
    source.search = new URLSearchParams({ example }).toString();
    source.hash = "";
    return createPreviewArticle(example, source.href);
  });
  const [article, setArticle] = useState(() => readPreviewNotes(base));
  useEffect(() => {
    const reload = (event: StorageEvent) => {
      if (event.key === null || event.key === previewNotesKey(base.entry.id))
        setArticle(readPreviewNotes(base));
    };
    window.addEventListener("storage", reload);
    return () => window.removeEventListener("storage", reload);
  }, [base]);
  const write: WriteReaderEdit = useCallback(
    async (entryId, edit) => {
      if (entryId !== base.entry.id) return;
      const next = applyPreviewEdit(readPreviewNotes(base), edit);
      savePreviewNotes(next);
      setArticle(next);
    },
    [base],
  );

  return (
    <ReadingEntry
      article={article}
      onBack={() => void navigate({ to: "/login", search: {} })}
      preview={{ studyPlatform: example, write }}
    />
  );
}
