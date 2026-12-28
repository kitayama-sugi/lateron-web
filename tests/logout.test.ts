import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { QueryClient } from "@tanstack/react-query";
import * as authApi from "../src/features/auth/api";
import { logoutSession } from "../src/features/auth/logout";
import { isPrivateQuery } from "../src/features/auth/queryCache";
import {
  getSessionToken,
  setSessionToken,
  subscribeSession,
} from "../src/features/auth/session";
import { ApiError } from "../src/lib/api";

const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
const originalFetch = globalThis.fetch;
let client: QueryClient;
let signOut: ReturnType<typeof spyOn<typeof authApi, "signOut">>;
const privateKeys = [["account", "session", 1], ["library", 1], ["library-body", 1, "body"]];
const publicKey = ["slots", "pricing"];

beforeEach(() => {
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { location: new URL("https://example.org/en/account") },
  });
  setSessionToken("first");
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  for (const key of [...privateKeys, publicKey]) client.setQueryData(key, "cached");
  signOut = spyOn(authApi, "signOut").mockResolvedValue(undefined);
  // Tests that exercise the real API must explicitly replace this guard.
  globalThis.fetch = (() => { throw new Error("Unexpected network call"); }) as typeof fetch;
});

afterEach(() => {
  signOut.mockRestore();
  client.clear();
  setSessionToken(null);
  globalThis.fetch = originalFetch;
  if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow);
  else Reflect.deleteProperty(globalThis, "window");
});

function expectRetained(token = "first") {
  expect(getSessionToken()).toBe(token);
  for (const key of [...privateKeys, publicKey]) expect(client.getQueryData(key)).toBe("cached");
}

test("logout orders sign-out, private cancellation, removal, then session clearing", async () => {
  const order: string[] = [];
  signOut.mockImplementation(async () => { order.push("signOut"); });
  const cancelQueries = client.cancelQueries.bind(client);
  spyOn(client, "cancelQueries").mockImplementation(async (filters) => {
    order.push("cancel");
    expect(filters?.predicate).toBe(isPrivateQuery);
    expectRetained();
    await cancelQueries(filters);
    order.push("cancelled");
  });
  const removeQueries = client.removeQueries.bind(client);
  spyOn(client, "removeQueries").mockImplementation((filters) => {
    order.push("remove");
    expect(filters?.predicate).toBe(isPrivateQuery);
    expectRetained();
    removeQueries(filters);
  });
  const stop = subscribeSession(() => {
    order.push("session");
    for (const key of privateKeys) expect(client.getQueryData(key)).toBeUndefined();
  });
  try {
    await logoutSession("first", client);
    expect(order).toEqual(["signOut", "cancel", "cancelled", "remove", "session"]);
    expect(getSessionToken()).toBeNull();
    expect(client.getQueryData(publicKey)).toBe("cached");
  } finally { stop(); }
});

test("only an ApiError 401 is ignored and still performs cleanup if the token is unchanged", async () => {
  signOut.mockRejectedValue(new ApiError("expired", 401, "UNAUTHORIZED"));
  await logoutSession("first", client);
  expect(getSessionToken()).toBeNull();
  for (const key of privateKeys) expect(client.getQueryData(key)).toBeUndefined();
  expect(client.getQueryData(publicKey)).toBe("cached");
});

for (const error of [new ApiError("network", 0, "NETWORK_ERROR"),
  new ApiError("forbidden", 403, "FORBIDDEN"), new ApiError("server", 500, "SERVER"),
  new Error("unexpected"), { status: 401 }]) {
  test(`logout retains session and caches for non-401 failure: ${JSON.stringify(error)}`, async () => {
    signOut.mockRejectedValue(error);
    const cancel = spyOn(client, "cancelQueries");
    const remove = spyOn(client, "removeQueries");
    await expect(logoutSession("first", client)).rejects.toBe(error);
    expect(cancel).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
    expectRetained();
  });
}

for (const unauthorized of [false, true]) {
  test(`token switch while signing out skips cancellation (401=${unauthorized})`, async () => {
    const response = Promise.withResolvers<void>();
    signOut.mockReturnValue(response.promise);
    const cancel = spyOn(client, "cancelQueries");
    const remove = spyOn(client, "removeQueries");
    const pending = logoutSession("first", client);
    setSessionToken("second");
    if (unauthorized) response.reject(new ApiError("expired", 401, "UNAUTHORIZED"));
    else response.resolve();
    await pending;
    expect(cancel).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
    expectRetained("second");
  });
}

test("token switch during cancellation skips removal and preserves the new session", async () => {
  const entered = Promise.withResolvers<void>();
  const cancelled = Promise.withResolvers<void>();
  spyOn(client, "cancelQueries").mockImplementation(async () => {
    entered.resolve();
    await cancelled.promise;
  });
  const remove = spyOn(client, "removeQueries");
  const pending = logoutSession("first", client);
  await entered.promise;
  setSessionToken("second");
  client.setQueryData(["library", 2], "second snapshot");
  cancelled.resolve();
  await pending;
  expect(remove).not.toHaveBeenCalled();
  expectRetained("second");
  expect(client.getQueryData(["library", 2])).toBe("second snapshot");
});

test("cancellation failure propagates without removing caches or clearing the session", async () => {
  const error = new Error("cancel failed");
  spyOn(client, "cancelQueries").mockRejectedValue(error);
  const remove = spyOn(client, "removeQueries");
  await expect(logoutSession("first", client)).rejects.toBe(error);
  expect(remove).not.toHaveBeenCalled();
  expectRetained();
});

test("logout aborts private in-flight bodies and late results cannot restore removed data", async () => {
  let signal!: AbortSignal;
  const body = Promise.withResolvers<string>();
  const key = ["library-body", 1, "pending"];
  const pending = client.fetchQuery({ queryKey: key, queryFn: (context) => {
    signal = context.signal;
    return body.promise;
  } }).catch(() => undefined);
  await logoutSession("first", client);
  expect(signal.aborted).toBe(true);
  body.resolve("late private content");
  await pending;
  expect(client.getQueryData(key)).toBeUndefined();
  expect(client.getQueryData(publicKey)).toBe("cached");
});

test("real transport 401 clears its own session before the helper's first token check", async () => {
  signOut.mockRestore();
  globalThis.fetch = (async () => Response.json({ error: { code: "UNAUTHORIZED" } }, { status: 401 })) as typeof fetch;
  const cancel = spyOn(client, "cancelQueries");
  await logoutSession("first", client);
  expect(getSessionToken()).toBeNull();
  // Existing behavior: session subscribers/page effects retire caches in this path.
  expect(cancel).not.toHaveBeenCalled();
  for (const key of [...privateKeys, publicKey]) expect(client.getQueryData(key)).toBe("cached");
});

test("an already-empty session still tolerates the transport's missing-token 401", async () => {
  signOut.mockRestore();
  setSessionToken(null);
  await logoutSession(null, client);
  expect(getSessionToken()).toBeNull();
  for (const key of privateKeys) expect(client.getQueryData(key)).toBeUndefined();
  expect(client.getQueryData(publicKey)).toBe("cached");
});

for (const entry of ["../src/routes/account.tsx", "../src/features/library/page/useLibraryAccount.ts"]) {
  test(`existing mutation delegates to shared logout: ${entry}`, async () => {
    const source = await Bun.file(new URL(entry, import.meta.url)).text();
    expect(source).toMatch(/mutationFn:\s*\(\)\s*=>\s*logoutSession\(token, queryClient\)/);
    expect(source).not.toMatch(/await signOut\(/);
  });
}
