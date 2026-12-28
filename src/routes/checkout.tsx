import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useHydrated } from "@tanstack/react-router";
import { catalogProducts, getCatalog } from "../features/account/checkout";
import { AuthShell } from "../features/auth/AuthShell";
import { getAccountSession } from "../features/auth/api";
import { checkoutSearch } from "../features/auth/destination";
import { useRequiredSession } from "../features/auth/hooks";
import { sessionRevision } from "../features/auth/session";
import { errorMessage } from "../lib/api";
import * as m from "../paraglide/messages.js";

export const Route = createFileRoute("/checkout")({
  validateSearch: checkoutSearch,
  head: () => ({ meta: [{ title: m.checkout_title() }] }),
  component: CheckoutPage,
});

function CheckoutPage() {
  const search = Route.useSearch();
  const hydrated = useHydrated();
  const token = useRequiredSession({ next: "checkout", ...search });
  const session = useQuery({
    queryKey: ["account", "session", sessionRevision()],
    queryFn: ({ signal }) => getAccountSession(signal),
    enabled: Boolean(token),
    retry: false,
  });
  const catalog = useQuery({
    queryKey: ["pricing"],
    queryFn: ({ signal }) => getCatalog(signal),
    enabled: Boolean(token),
  });
  const products = catalogProducts(catalog.data ?? {});
  const selected = products.find(
    ({ search: item }) =>
      item.plan === search.plan &&
      (item.plan === "pro" || item.pack === search.pack),
  );
  const failed = session.isError ? session : catalog.isError ? catalog : null;
  return (
    <AuthShell
      title={hydrated && selected ? selected.name : m.checkout_title()}
      subtitle={session.data?.user.email ?? ""}
      footer={
        <>
          <Link to="/account">{m.nav_account()}</Link>
          <Link to="/">{m.library_open()}</Link>
        </>
      }
    >
      <div className="auth-form">
        {failed ? (
          <>
            <p role="alert" className="form-notice">
              {session.error
                ? errorMessage(session.error)
                : m.checkout_failed()}
            </p>
            <button
              className="cta-secondary auth-submit"
              onClick={() => void failed.refetch()}
            >
              {m.account_reload()}
            </button>
          </>
        ) : !token || !session.data || !catalog.data ? (
          <p role="status">{m.account_loading()}</p>
        ) : selected ? (
          <>
            <strong className="text-center">{selected.price}</strong>
            {selected.href ? (
              <a
                className="cta-primary auth-submit"
                href={selected.href}
                rel="noreferrer"
              >
                {m.checkout_continue()}
              </a>
            ) : (
              <p role="status" className="form-notice">
                {m.checkout_unavailable()}
              </p>
            )}
            <Link
              to="/checkout"
              search={{}}
              className="cta-secondary auth-submit"
            >
              {m.checkout_plans()}
            </Link>
          </>
        ) : (
          products
            .filter((item) => !search.plan || item.search.plan === search.plan)
            .map((item) => (
              <Link
                key={item.name}
                className="cta-secondary auth-submit"
                to="/checkout"
                search={item.search}
              >
                {item.name} · {item.price}
              </Link>
            ))
        )}
      </div>
    </AuthShell>
  );
}
