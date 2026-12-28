import { librarySearch } from "../features/auth/destination";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback } from "react";
import { sessionRevision } from "../features/auth/session";
import { useRequiredSession } from "../features/auth/hooks";
import { LibraryPage } from "../features/library/LibraryPage";
import * as m from "../paraglide/messages.js";

export const Route = createFileRoute("/")({
  validateSearch: librarySearch,
  head: () => ({ meta: [{ title: m.library_title() }] }),
  component: LibraryRoute,
});

function LibraryRoute() {
  const search = Route.useSearch();
  const { read } = search;
  const preview =
    import.meta.env.DEV && import.meta.env.VITE_LIBRARY_PREVIEW === "1";
  const token = useRequiredSession(search, preview);
  const navigate = useNavigate();
  const onRead = useCallback(
    (id: string | undefined) =>
      void navigate({ to: "/", search: { read: id } }),
    [navigate],
  );
  if (!token && !preview)
    return (
      <main className="account-loading" role="status">
        {m.account_loading()}
      </main>
    );
  return (
    <LibraryPage
      key={sessionRevision()}
      token={token}
      read={read}
      onRead={onRead}
    />
  );
}
