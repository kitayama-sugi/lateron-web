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
import { createTimelineArticle } from "../features/library/preview/timeline";
import {
  applyPreviewEdit,
  previewNotesKey,
  readPreviewNotes,
  savePreviewNotes,
} from "../features/library/preview/notes";
import type { WriteReaderEdit } from "../features/library/reader/edits";
import { ReaderLoadingSkeleton } from "../features/library/reader/ReaderLoadingSkeleton";
import * as m from "../paraglide/messages.js";

type PreviewSearch = { example?: PreviewExample; view?: "whiteboard" };
export const Route = createFileRoute("/preview")({
  validateSearch: (search: Record<string, unknown>): PreviewSearch => ({
    example:
      search.example === "bilibili" ||
      search.example === "youtube" ||
      search.example === "memory" || search.example === "timeline"
        ? search.example
        : undefined,
    view: search.view === "whiteboard" ? "whiteboard" : undefined,
  }),
  head: () => ({ meta: [{ title: m.preview_title() }] }),
  component: PreviewRoute,
});

function PreviewRoute() {
  const { example = "youtube", view } = Route.useSearch();
  const hydrated = useHydrated();
  return hydrated ? (
    <PreviewEntry
      key={example}
      example={example}
      whiteboard={view === "whiteboard"}
    />
  ) : (
    <ReaderLoadingSkeleton />
  );
}

function PreviewEntry({
  example,
  whiteboard,
}: {
  example: PreviewExample;
  whiteboard: boolean;
}) {
  const navigate = useNavigate();
  const [base] = useState(() => {
    const source = new URL(window.location.href);
    source.search = new URLSearchParams({ example }).toString();
    source.hash = "";
    return example === "timeline"
      ? createTimelineArticle(source.href)
      : createPreviewArticle(example, source.href);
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
      whiteboard={whiteboard}
      onWhiteboard={(open) =>
        void navigate({
          to: "/preview",
          search: { example, view: open ? "whiteboard" : undefined },
        })
      }
      onBack={() => void navigate({ to: "/login", search: {} })}
      preview={{
        studyPlatform: example === "youtube" || example === "bilibili" ? example : undefined,
        write,
        picker: (
          <select
            className="reader-preview-picker"
            aria-label={m.preview_choose_example()}
            value={example}
            onChange={(event) =>
              void navigate({
                to: "/preview",
                search: {
                  example:
                    event.target.value === "timeline"
                      ? "timeline"
                      : event.target.value === "memory"
                        ? "memory"
                      : event.target.value === "bilibili"
                        ? "bilibili"
                        : "youtube",
                  view:
                    whiteboard || event.target.value === "memory" || event.target.value === "timeline"
                      ? "whiteboard"
                      : undefined,
                },
              })
            }
          >
            <option value="timeline">{m.preview_timeline_example()}</option>
            <option value="memory">{m.preview_memory_example()}</option>
            <option value="youtube">{m.preview_youtube_example()}</option>
            <option value="bilibili">{m.preview_bilibili_example()}</option>
          </select>
        ),
      }}
    />
  );
}
