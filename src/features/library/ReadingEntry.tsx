import { lazy, Suspense } from "react";
import type { ReaderProps } from "./reader";
import { ReaderLoadingSkeleton } from "./reader/ReaderLoadingSkeleton";
import { useArticleBody } from "./reader/useArticleBody";

const LibraryReader = lazy(async () => ({
  default: (await import("./reader")).LibraryReader,
}));

export function ReadingEntry(reader: ReaderProps) {
  const body = useArticleBody(reader.article, Boolean(reader.preview));
  return (
    <Suspense fallback={<ReaderLoadingSkeleton />}>
      <LibraryReader {...reader} body={body} />
    </Suspense>
  );
}
