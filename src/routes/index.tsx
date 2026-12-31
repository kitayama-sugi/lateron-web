import { librarySearch } from "../features/auth/destination";
import {
  createFileRoute,
  useHydrated,
  useNavigate,
} from "@tanstack/react-router";
import { useCallback } from "react";
import { sessionRevision } from "../features/auth/session";
import { useRequiredSession } from "../features/auth/hooks";
import { LibraryPage } from "../features/library/LibraryPage";
import { LibraryLoadingSkeleton } from "../features/library/page/LibraryStates";
import { ReaderLoadingSkeleton } from "../features/library/reader/ReaderLoadingSkeleton";
import * as m from "../paraglide/messages.js";

export const Route = createFileRoute("/")({
  validateSearch: librarySearch,
  head: () => ({
    meta: [{ title: m.library_title() }],
    scripts: [
      {
        children: `{ const read = new URLSearchParams(location.search).get("read"); document.documentElement.toggleAttribute("data-initial-reader", !!read && read.length <= 128); }`,
      },
    ],
  }),
  component: LibraryRoute,
});

function LibraryRoute() {
  const search = Route.useSearch();
  const { read } = search;
  const hydrated = useHydrated();
  const preview =
    import.meta.env.DEV && import.meta.env.VITE_LIBRARY_PREVIEW === "1";
  const token = useRequiredSession(search, preview);
  const navigate = useNavigate();
  const onRead = useCallback(
    (id: string | undefined, whiteboard?: boolean) =>
      void navigate({
        to: "/",
        search: {
          read: id,
          view: whiteboard === undefined ? undefined : whiteboard ? "whiteboard" : "reader",
        },
      }),
    [navigate],
  );
  if (!token && !preview) {
    if (hydrated)
      return read ? <ReaderLoadingSkeleton /> : <LibraryLoadingSkeleton />;
    return (
      <div className="initial-library-loading">
        <LibraryLoadingSkeleton />
        <ReaderLoadingSkeleton />
      </div>
    );
  }
  return (
    <LibraryPage
      key={sessionRevision()}
      token={token}
      read={read}
      whiteboard={search.view ? search.view === "whiteboard" : undefined}
      onRead={onRead}
    />
  );
}
