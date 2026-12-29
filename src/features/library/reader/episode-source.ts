import { getVerifiedUserId, sessionRevision } from "../../auth/session";
import { episodeResultMatches, type ReaderEpisode, type ReaderPlaylist } from "./episodes";

function exchange(type: string, playlist: ReaderPlaylist, episode: ReaderEpisode, signal: AbortSignal, timeout: number) {
  const requestId = crypto.randomUUID();
  return new Promise<Record<string, unknown>>((resolve, reject) => {
    const cleanup = () => { clearTimeout(timer); window.removeEventListener("message", receive); signal.removeEventListener("abort", aborted); };
    const aborted = () => { cleanup(); reject(new DOMException("Aborted", "AbortError")); };
    const receive = (event: MessageEvent) => {
      if (event.source !== window || event.origin !== location.origin || event.data?.source !== "lateron-extension" ||
        event.data.type !== type || event.data.requestId !== requestId) return;
      cleanup();
      resolve(event.data.result && typeof event.data.result === "object" ? event.data.result : {});
    };
    const timer = setTimeout(() => { cleanup(); reject(Error(type === "episode-ping" ? "extension_required" : "source_unavailable")); }, timeout);
    if (signal.aborted) { aborted(); return; }
    window.addEventListener("message", receive);
    signal.addEventListener("abort", aborted, { once: true });
    window.postMessage({ source: "lateron-reader", type, requestId, parentUrl: playlist.sourceUrl,
      episodeId: episode.id, sourceUrl: episode.sourceUrl, userId: getVerifiedUserId() }, location.origin);
  });
}

export async function loadReaderEpisode(playlist: ReaderPlaylist, episode: ReaderEpisode, signal: AbortSignal) {
  const revision = sessionRevision();
  if (!getVerifiedUserId()) throw Error("not_signed_in");
  const ping = await exchange("episode-ping", playlist, episode, signal, 1200);
  signal.throwIfAborted();
  if (revision !== sessionRevision()) throw new DOMException("Session changed", "AbortError");
  if (ping.version !== 1) throw Error("extension_required");
  // Includes account verification (20s), source-page readiness (20s) and
  // bounded capture (45s), plus a small margin for browser messaging.
  const response = await exchange("episode", playlist, episode, signal, 95_000);
  signal.throwIfAborted();
  if (revision !== sessionRevision()) throw new DOMException("Session changed", "AbortError");
  if (typeof response.error === "string") throw Error(response.error);
  const result = response.parseResult;
  if (!result || typeof result !== "object" || !episodeResultMatches(playlist, episode, result as Record<string, unknown>))
    throw Error("episode_mismatch");
  return { ...(result as Record<string, unknown>), subtitleResult: response.subtitleResult ?? null };
}
