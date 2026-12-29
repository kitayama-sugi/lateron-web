import { useEffect, useMemo, useRef, useState } from "react";
import { sessionRevision } from "../../auth/session";
import * as m from "../../../paraglide/messages.js";
import { createReaderMediaIndex, type ReaderMediaIndex } from "./media";
import { loadReaderEpisode } from "./episode-source";
import type { ReaderEpisode } from "./episodes";
import { ReaderVideo } from "./ReaderVideo";

interface EpisodePlayback {
  id: string;
  index: ReaderMediaIndex;
  initialPosition: number;
}

function EpisodePlayer({ playback, canonicalUrl, preparing, onReady, onFailure, onPositionChange }: {
  playback: EpisodePlayback;
  canonicalUrl: string;
  preparing: boolean;
  onReady?: () => void;
  onFailure?: () => void;
  onPositionChange: (position: number) => void;
}) {
  const video = playback.index.resources.find(resource => resource.kind === "video");
  // Promoting the already-playing candidate must not detach and reload its audio.
  const sources = useMemo(
    () => video ? playback.index.resolveVideoSources(video) : [],
    [playback.index, video],
  );
  return (
    <ReaderVideo
      media={video}
      sources={sources}
      posterUrl={video ? playback.index.resolvePosterUrl(video) : playback.index.coverUrl}
      canonicalUrl={canonicalUrl}
      initialPosition={playback.initialPosition}
      preloadEpisode={preparing}
      onPlaybackFailure={onFailure}
      onPlaybackReady={onReady}
      onPositionChange={onPositionChange}
    />
  );
}

export function ReaderEpisodeVideo({ mediaIndex }: { mediaIndex: ReaderMediaIndex }) {
  const playlist = mediaIndex.playlist!;
  const first = playlist.entries.find(entry => entry.id === playlist.selectedId);
  const [current, setCurrent] = useState<EpisodePlayback>({ id: first?.id || "", index: mediaIndex, initialPosition: 0 });
  const [pending, setPending] = useState<EpisodePlayback>();
  const pendingRef = useRef<EpisodePlayback | undefined>(undefined);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState<ReaderEpisode>();
  const cache = useRef(new Map<string, ReaderMediaIndex>());
  const progress = useRef(new Map<string, number>());
  const controller = useRef<AbortController | undefined>(undefined);
  const identity = JSON.stringify([sessionRevision(), playlist.sourceUrl, playlist.selectedId,
    mediaIndex.resources.flatMap(resource => resource.variants.map(variant => variant.url))]);
  useEffect(() => {
    controller.current?.abort();
    cache.current.clear();
    progress.current.clear();
    if (first) cache.current.set(first.id, mediaIndex);
    setCurrent({ id: first?.id || "", index: mediaIndex, initialPosition: 0 });
    pendingRef.current = undefined;
    setPending(undefined);
    setError("");
    setLoading(false);
    setAttempt(undefined);
    return () => controller.current?.abort();
  }, [identity]);
  const failed = () => {
    if (!pendingRef.current) return;
    cache.current.delete(pendingRef.current.id);
    pendingRef.current = undefined;
    setPending(undefined);
    setLoading(false);
    setError(m.reader_episode_failed());
  };
  useEffect(() => {
    if (!pending) return;
    const timer = setTimeout(failed, 15_000);
    return () => clearTimeout(timer);
  }, [pending]);
  const stage = (episode: ReaderEpisode, index: ReaderMediaIndex) => {
    const candidate = { id: episode.id, index, initialPosition: progress.current.get(episode.id) || 0 };
    pendingRef.current = candidate;
    setPending(candidate);
  };
  const select = async (episode: ReaderEpisode) => {
    if (loading || episode.unavailable || episode.id === current.id) return;
    const cached = cache.current.get(episode.id);
    const reusable = cached && cached.resources.some(resource => resource.kind === "video" &&
      cached.resolveVideoSources(resource).some(source => !source.isExpired));
    setError("");
    setAttempt(episode);
    if (reusable) {
      setLoading(true);
      stage(episode, cached);
      return;
    }
    controller.current?.abort();
    const abort = new AbortController();
    controller.current = abort;
    setLoading(true);
    try {
      const result = await loadReaderEpisode(playlist, episode, abort.signal);
      const index = createReaderMediaIndex(result, episode.sourceUrl, episode.thumbnailUrl);
      const video = index.resources.find(resource => resource.kind === "video");
      if (!video || !index.resolveVideoSources(video).some(source => !source.isExpired)) {
        throw Error("episode_unavailable");
      }
      stage(episode, index);
    } catch (failure) {
      if (abort.signal.aborted) return;
      const code = failure instanceof Error ? failure.message : "source_unavailable";
      setLoading(false);
      setError(code === "extension_required" || code === "not_signed_in" ? m.reader_episode_extension_required()
        : code === "account_mismatch" ? m.reader_episode_account_mismatch()
        : code === "episode_not_saved" ? m.reader_episode_collect_again()
        : code === "permission_required" ? m.reader_episode_permission_required() : m.reader_episode_failed());
    }
  };
  const selected = playlist.entries.find(entry => entry.id === current.id);
  const selectedIndex = selected ? playlist.entries.indexOf(selected) : -1;
  const previous = playlist.entries.slice(0, Math.max(0, selectedIndex)).reverse().find(entry => !entry.unavailable);
  const next = playlist.entries.slice(selectedIndex + 1).find(entry => !entry.unavailable);
  const buttonProps = (episode: ReaderEpisode | undefined) => ({
    "data-lateron-playlist-source": playlist.sourceUrl,
    "data-lateron-episode-id": episode?.id,
    "data-lateron-episode-source": episode?.sourceUrl,
  });
  return (
    <div className="reader-episode-video">
      <div className="reader-episode-controls">
        <button
          type="button"
          className="reader-media-action-btn"
          {...buttonProps(previous)}
          disabled={loading || !previous}
          onClick={() => previous && void select(previous)}
        >
          {m.reader_episode_previous()}
        </button>
        <label>
          {m.reader_episode_select()}
          <select
            aria-label={m.reader_episode_select()}
            value={current.id}
            disabled={loading}
            data-lateron-playlist-source={playlist.sourceUrl}
            onChange={event => {
              const episode = playlist.entries.find(entry => entry.id === event.target.value);
              if (episode) void select(episode);
            }}
          >
            {!current.id && <option value="">{m.reader_episode_choose()}</option>}
            {playlist.entries.map(episode => (
              <option
                key={episode.id}
                value={episode.id}
                disabled={episode.unavailable}
                data-lateron-episode-id={episode.id}
                data-lateron-episode-source={episode.sourceUrl}
              >
                {episode.index}. {episode.title}
                {episode.unavailable ? ` · ${m.reader_episode_unavailable()}` : ""}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="reader-media-action-btn"
          {...buttonProps(next)}
          disabled={loading || !next}
          onClick={() => next && void select(next)}
        >
          {m.reader_episode_next()}
        </button>
      </div>
      {loading && (
        <p className="reader-media-caption" role="status">{m.reader_episode_loading()}</p>
      )}
      {error && (
        <p className="reader-media-caption" role="status">
          {error}{" "}
          {attempt && (
            <a href={attempt.sourceUrl} target="_blank" rel="noopener noreferrer">
              {m.reader_media_open_original()}
            </a>
          )}
        </p>
      )}
      {playlist.hasMore && (
        <p className="reader-media-caption">{m.reader_episode_partial()}</p>
      )}
      <div className="reader-episode-players">
        {[current, ...(pending ? [pending] : [])].map(playback => {
          const episode = playlist.entries.find(entry => entry.id === playback.id);
          const preparing = playback === pending;
          return (
            <div
              key={playback.id || playlist.sourceUrl}
              className={preparing ? "reader-episode-preparing" : undefined}
              aria-hidden={preparing || undefined}
              inert={preparing || undefined}
            >
              <EpisodePlayer
                playback={playback}
                canonicalUrl={episode?.sourceUrl || playlist.sourceUrl}
                preparing={preparing}
                onFailure={preparing ? failed : undefined}
                onReady={preparing ? () => {
                  if (pendingRef.current !== playback) return;
                  cache.current.set(playback.id, playback.index);
                  setCurrent(playback);
                  pendingRef.current = undefined;
                  setPending(undefined);
                  setLoading(false);
                } : undefined}
                onPositionChange={position => {
                  if (!preparing && playback.id) progress.current.set(playback.id, position);
                }}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}
