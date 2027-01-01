import { ApiError, apiRequest } from "../../lib/api";
import {
  getSessionToken,
  sessionRevision,
  setSessionToken,
} from "../auth/session";
import * as m from "../../paraglide/messages.js";

import type { LibrarySnapshot, MarkColor, MarkStyle, TextBlockAnchor } from "./types";
import {
  decodeLibrarySnapshot,
  decodeWriteReceipt,
  invalidSyncResponse,
  isRecord,
  type ArticleMutation,
  type TaxonomyMutation,
} from "./sync-model";

const syncPath = "/api/v1/account/library/sync";
let lastMicros = 0;
let syncClient = "";

export function generateUuid(): string {
  const cryptoObj =
    typeof globalThis !== "undefined" ? globalThis.crypto : undefined;
  if (cryptoObj && typeof cryptoObj.randomUUID === "function") {
    return cryptoObj.randomUUID();
  }
  if (cryptoObj && typeof cryptoObj.getRandomValues === "function") {
    const bytes = new Uint8Array(16);
    cryptoObj.getRandomValues(bytes);
    bytes[6] = (bytes[6]! & 0x0f) | 0x40;
    bytes[8] = (bytes[8]! & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(
      "",
    );
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (char) => {
    const rand = (Math.random() * 16) | 0;
    const value = char === "x" ? rand : (rand & 0x3) | 0x8;
    return value.toString(16);
  });
}

function clientId() {
  if (syncClient) return syncClient;
  const key = "lateron.website.sync-client.v1";
  try {
    const stored = window.localStorage.getItem(key);
    if (stored) return (syncClient = stored);
    syncClient = generateUuid();
    window.localStorage.setItem(key, syncClient);
  } catch {
    syncClient = generateUuid();
  }
  return syncClient;
}

function savedMicros() {
  const current = Date.now() * 1000;
  lastMicros = Math.max(current, lastMicros + 1);
  return lastMicros;
}

async function syncRequest(
  endpoint: "exchange" | "body/get",
  body: unknown,
  signal?: AbortSignal,
  keepalive?: boolean,
) {
  const response = await apiRequest<unknown>(`${syncPath}/${endpoint}`, {
    method: "POST",
    body,
    authenticated: true,
    syncClient: clientId(),
    signal,
    keepalive,
  });
  if (!isRecord(response.body) || !isRecord(response.body.data)) invalidSyncResponse();
  return response.body.data;
}


export function isContentAddressedBodyKey(key: string): boolean {
  return /^[sp]1:[0-9a-f]{64}$/.test(key);
}

export async function loadArticleBody(
  key: string,
  signal?: AbortSignal,
): Promise<string> {
  const revision = sessionRevision();
  const checkActive = () => {
    signal?.throwIfAborted();
    if (revision !== sessionRevision())
      throw new DOMException("Session changed", "AbortError");
  };
  checkActive();
  if (typeof key !== "string" || !key) return invalidSyncResponse();
  const body = await syncRequest(
    "body/get",
    { key },
    signal,
  );
  checkActive();
  if (!body || body.key !== key || typeof body.markdown !== "string") {
    return invalidSyncResponse();
  }
  return body.markdown;
}

// Bind snapshot fetches to a single mounted library session.
// Article bodies are loaded on demand when a reader view opens.
export function createLibraryLoader() {
  const revision = sessionRevision();
  let previous: LibrarySnapshot | undefined;
  let requested = 0;
  let completed = 0;
  return async (signal?: AbortSignal) => {
    if (revision !== sessionRevision()) {
      previous = undefined;
      throw new DOMException("Session changed", "AbortError");
    }
    const request = ++requested;
    const snapshot = await fetchLibrarySnapshot(signal, previous);
    signal?.throwIfAborted();
    if (revision !== sessionRevision()) {
      previous = undefined;
      throw new DOMException("Session changed", "AbortError");
    }
    // A cancelled/older request must not roll back the conditional-read cursor.
    if (request > completed) {
      previous = snapshot;
      completed = request;
    }
    return snapshot;
  };
}

export async function loadLibrary(
  signal?: AbortSignal,
): Promise<LibrarySnapshot> {
  return fetchLibrarySnapshot(signal);
}

async function fetchLibrarySnapshot(
  signal?: AbortSignal,
  previous?: LibrarySnapshot,
): Promise<LibrarySnapshot> {
  const revision = sessionRevision();
  const checkActive = () => {
    signal?.throwIfAborted();
    if (revision !== sessionRevision())
      throw new DOMException("Session changed", "AbortError");
  };
  checkActive();
  const source = await syncRequest(
    "exchange",
    { reader: true, ...(previous ? { version: previous.version } : {}) },
    signal,
  );
  checkActive();
  return decodeLibrarySnapshot(source, previous);
}

export async function writeLibraryOperation(
  entry: string,
  operation: ArticleMutation,
  keepalive = false,
) {
  const response = await syncRequest(
    "exchange",
    { operation: { entry, time: savedMicros(), ...operation } },
    undefined,
    keepalive,
  );
  return decodeWriteReceipt(response);
}
export async function writeTaxonomyOperation(
  operation: TaxonomyMutation,
) {
  const response = await syncRequest(
    "exchange",
    { operation: { time: savedMicros(), ...operation } },
  );
  return decodeWriteReceipt(response);
}

export function createFolder(name: string, parentId?: string | null) {
  const trimmed = name.trim();
  if (!trimmed) {
    return Promise.reject(
      new ApiError(m.library_folder_name_placeholder(), 400, "INVALID_NAME"),
    );
  }
  return writeTaxonomyOperation({
    type: "folderCreate",
    id: generateUuid(),
    name: trimmed,
    parentId: parentId ?? null,
  });
}

export function updateFolder(
  id: string,
  name: string,
  parentId?: string | null,
) {
  const trimmed = name.trim();
  if (!trimmed) {
    return Promise.reject(
      new ApiError(m.library_folder_name_placeholder(), 400, "INVALID_NAME"),
    );
  }
  return writeTaxonomyOperation({
    type: "folderUpdate",
    id,
    name: trimmed,
    ...(parentId !== undefined ? { parentId } : {}),
  });
}

export function deleteFolder(id: string) {
  return writeTaxonomyOperation({
    type: "folderDelete",
    id,
  });
}

export function createTag(name: string) {
  const trimmed = name.trim();
  if (!trimmed) {
    return Promise.reject(
      new ApiError(m.library_tag_name_placeholder(), 400, "INVALID_NAME"),
    );
  }
  return writeTaxonomyOperation({
    type: "tagCreate",
    id: generateUuid(),
    name: trimmed,
  });
}

export function updateTag(id: string, name: string) {
  const trimmed = name.trim();
  if (!trimmed) {
    return Promise.reject(
      new ApiError(m.library_tag_name_placeholder(), 400, "INVALID_NAME"),
    );
  }
  return writeTaxonomyOperation({
    type: "tagUpdate",
    id,
    name: trimmed,
  });
}

export function deleteTag(id: string) {
  return writeTaxonomyOperation({
    type: "tagDelete",
    id,
  });
}

export function setEntryFlag(
  entry: string,
  field: "isRead" | "isStarred" | "isArchived",
  value: boolean,
) {
  const fields = { isRead: "is_read", isStarred: "is_starred", isArchived: "is_archived" } as const;
  return writeLibraryOperation(entry, { type: "flag", field: fields[field], value });
}

export function setEntryFolder(entry: string, folderId: string | null) {
  return writeLibraryOperation(entry, { type: "folder", folder: folderId });
}

export function setEntryTag(entry: string, tagId: string, enabled: boolean) {
  return writeLibraryOperation(entry, { type: "tag", tag: tagId, enabled });
}

export function saveReadingPosition(
  entry: string,
  block: number,
  text: string,
  progress: number,
  keepalive = false,
) {
  return writeLibraryOperation(
    entry,
    {
      type: "position",
      block,
      text,
      fraction: 0,
      progress,
    },
    keepalive,
  );
}

export function saveArticleNote(entry: string, text: string) {
  return writeLibraryOperation(entry, { type: "note", text });
}

export function saveHighlight(
  entry: string,
  quote: string,
  anchors: TextBlockAnchor[],
  color: MarkColor = "purple",
  style: MarkStyle = "background",
) {
  return writeLibraryOperation(entry, {
    type: "highlight",
    quote,
    anchors,
    color,
    style,
  });
}

export function saveThought(
  entry: string,
  quote: string,
  anchors: TextBlockAnchor[],
  text: string,
) {
  return writeLibraryOperation(entry, {
    type: "writeThought",
    quote,
    anchors,
    text,
  });
}

export function removeHighlight(
  entry: string,
  quote: string,
  anchors: TextBlockAnchor[],
) {
  return writeLibraryOperation(entry, { type: "unhighlight", quote, anchors });
}

/**
 * 服务端在每次建连（含重连）时立即发送 update，统一由事件触发补拉。
 */
export function watchLibraryEvents(onUpdate: () => void) {
  const controller = new AbortController();
  let active = true;
  const token = getSessionToken();
  const revision = sessionRevision();
  const isCurrent = () =>
    active &&
    !controller.signal.aborted &&
    !!token &&
    getSessionToken() === token &&
    sessionRevision() === revision;

  const wait = (milliseconds: number) =>
    new Promise<void>((resolve) => {
      const finish = () => {
        window.clearTimeout(timer);
        controller.signal.removeEventListener("abort", finish);
        resolve();
      };
      const timer = window.setTimeout(finish, milliseconds);
      controller.signal.addEventListener("abort", finish, { once: true });
      if (controller.signal.aborted) finish();
    });

  const run = async () => {
    while (isCurrent()) {
      try {
        const response = await fetch(`${syncPath}/events`, {
          headers: {
            Accept: "text/event-stream",
            Authorization: `Bearer ${token}`,
            "x-folinel-sync-version": "1",
            "x-folinel-sync-client": clientId(),
          },
          credentials: "omit",
          cache: "no-store",
          redirect: "error",
          signal: controller.signal,
        });
        if (response.status === 401 && isCurrent()) setSessionToken(null);
        if (!isCurrent() || !response.ok || !response.body) {
          await response.body?.cancel();
          if (
            !isCurrent() ||
            [400, 401, 403, 404, 405, 410, 422, 426, 501].includes(response.status)
          )
            return;
        } else {
          const reader = response.body.getReader();
          const decoder = new TextDecoder();
          let buffer = "";
          let event = "";
          let skipLeadingLf = false;
          try {
            while (isCurrent()) {
              const chunk = await reader.read();
              if (!isCurrent() || chunk.done) break;
              let text = decoder.decode(chunk.value, { stream: true });
              if (text.length && skipLeadingLf) {
                if (text.startsWith("\n")) text = text.slice(1);
                skipLeadingLf = false;
              }
              buffer += text;
              let separator: RegExpExecArray | null;
              while ((separator = /\r\n|\r|\n/.exec(buffer))) {
                skipLeadingLf =
                  separator[0] === "\r" &&
                  separator.index === buffer.length - 1;
                const line = buffer.slice(0, separator.index);
                buffer = buffer.slice(separator.index + separator[0].length);
                if (!line) {
                  if (event === "update" && isCurrent()) onUpdate();
                  event = "";
                } else {
                  const colon = line.indexOf(":");
                  const field = colon < 0 ? line : line.slice(0, colon);
                  const value =
                    colon < 0 ? "" : line.slice(colon + 1).replace(/^ /, "");
                  if (field === "event") event = value;
                }
              }
              if (buffer.length > 65_536) throw new Error("Invalid SSE line");
            }
          } finally {
            try {
              await reader.cancel();
            } finally {
              reader.releaseLock();
            }
          }
        }
      } catch {
        // Temporary failures retry after a delay; cancellation exits the loop.
      }
      if (isCurrent()) await wait(1500);
    }
  };

  void run();
  return () => {
    active = false;
    controller.abort();
  };
}
