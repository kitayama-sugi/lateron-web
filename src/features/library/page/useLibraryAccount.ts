import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { currentMembership, getMemberships } from "../../account/api";
import { logoutSession } from "../../auth/logout";
import { useNavAccount } from "../../auth/hooks";
import { sessionRevision } from "../../auth/session";
import * as m from "../../../paraglide/messages.js";

export function useLibraryAccount(token: string | null) {
  const localPreview = Boolean(import.meta.env.DEV && !token);
  const queryClient = useQueryClient();
  const { email: navEmail } = useNavAccount();

  const memberships = useQuery({
    queryKey: ["account", "memberships", sessionRevision()],
    queryFn: ({ signal }) => getMemberships(signal),
    enabled: Boolean(token) && !localPreview,
    retry: false,
    staleTime: 30_000,
  });
  const membership = currentMembership(memberships.data);
  const planIsPaid = localPreview || membership.label !== "Free";
  const planLabel = localPreview
    ? "Local"
    : memberships.data
      ? planIsPaid
        ? membership.label
        : m.library_plan_free()
      : "—";
  const email = localPreview ? "local@lateron.dev" : navEmail;

  const logout = useMutation({
    mutationFn: () => logoutSession(token, queryClient),
  });

  return {
    email,
    planIsPaid,
    planLabel,
    planExpiresAt: membership.expiresAt,
    logout,
  };
}
