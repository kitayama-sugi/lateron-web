import { lazy, Suspense, useMemo } from "react";
import * as m from "../../paraglide/messages.js";
import { errorMessage } from "../../lib/api";
import type { ReaderProps } from "./reader";
import { ReaderLoadingSkeleton } from "./reader/ReaderLoadingSkeleton";
import { useArticleBody } from "./reader/useArticleBody";

const LibraryReader = lazy(async () => ({
  default: (await import("./reader")).LibraryReader,
}));
const Whiteboard = lazy(async () => ({
  default: (await import("./whiteboard/Whiteboard")).Whiteboard,
}));

export function ReadingEntry({
  whiteboard,
  onWhiteboard,
  ...reader
}: Omit<ReaderProps, "onOpenWhiteboard"> & {
  whiteboard: boolean;
  onWhiteboard: (open: boolean) => void;
}) {
  const body = useArticleBody(reader.article, Boolean(reader.preview));
  // Synced snapshots carry body keys. A direct whiteboard link needs the same
  // resolved Markdown as a whiteboard opened from an already-loaded reader.
  const article = useMemo(
    () =>
      reader.article.markdown === body.markdown
        ? reader.article
        : { ...reader.article, markdown: body.markdown },
    [reader.article, body.markdown],
  );
  if (whiteboard && !body.isReady) {
    if (body.error == null) return <ReaderLoadingSkeleton />;
    return (
      <main className="library-state-main">
        <section className="library-state-card" role="alert">
          <h1>{m.reader_body_load_failed()}</h1>
          <p>{errorMessage(body.error)}</p>
          <div className="library-state-actions">
            <button
              type="button"
              className="cta-secondary"
              onClick={() => onWhiteboard(false)}
            >
              {m.reader_back_to_article()}
            </button>
            <button
              type="button"
              className="cta-primary"
              disabled={body.isFetching}
              onClick={body.retry}
            >
              {m.account_reload()}
            </button>
          </div>
        </section>
      </main>
    );
  }
  return (
    <Suspense fallback={<ReaderLoadingSkeleton />}>
      {whiteboard ? (
        <Whiteboard
          article={article}
          preview={Boolean(reader.preview)}
          previewPicker={reader.preview?.picker}
          onBack={() => onWhiteboard(false)}
        />
      ) : (
        <LibraryReader
          {...reader}
          body={body}
          onOpenWhiteboard={() => onWhiteboard(true)}
        />
      )}
    </Suspense>
  );
}
