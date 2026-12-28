import type { QueryClient } from "@tanstack/react-query";
import { ApiError } from "../../lib/api";
import { signOut } from "./api";
import { isPrivateQuery } from "./queryCache";
import { getSessionToken, setSessionToken } from "./session";

export async function logoutSession(
  token: string | null,
  queryClient: QueryClient,
): Promise<void> {
  try {
    await signOut();
  } catch (error) {
    if (!(error instanceof ApiError && error.status === 401)) throw error;
  }
  if (token !== getSessionToken()) return;
  await queryClient.cancelQueries({ predicate: isPrivateQuery });
  if (token !== getSessionToken()) return;
  queryClient.removeQueries({ predicate: isPrivateQuery });
  setSessionToken(null);
}
