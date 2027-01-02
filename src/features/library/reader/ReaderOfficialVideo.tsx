import {
  useCallback,
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import * as m from "../../../paraglide/messages.js";
import { episodeResultMatches } from "./episodes";
import type { ReaderMediaIndex } from "./media";
import {
  listenToYouTubeClock,
  officialReplayUrl,
  officialVideoEmbed,
  type OfficialVideoEmbed,
  type YouTubeClockListener,
} from "./official-video";

export interface OfficialReplay {
  sourceUrl: string;
  startMs: number;
  revision: number;
}

const subscribeToOrigin = () => () => {};
const clientOrigin = () => window.location.origin;
const serverOrigin = () => "";

export function OfficialVideoFrame({
  embed,
  replay,
  className,
  onClock,
}: {
  embed: OfficialVideoEmbed;
  replay?: OfficialReplay;
  className?: string;
  onClock?: YouTubeClockListener;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const id = useId();
  const origin = useSyncExternalStore(
    subscribeToOrigin,
    clientOrigin,
    serverOrigin,
  );
  const withClock = embed.platform === "youtube" && !!onClock;
  const url = new URL(
    replay ? officialReplayUrl(embed, replay.startMs) : embed.embedUrl,
  );
  if (withClock) {
    url.searchParams.set("enablejsapi", "1");
    if (origin) url.searchParams.set("origin", origin);
  }
  const frameKey = `${url.href}:${replay?.revision ?? 0}`;
  const report = useEffectEvent<YouTubeClockListener>((videoId, timeMs) => {
    onClock?.(videoId, timeMs);
  });
  useLayoutEffect(() => {
    if (withClock && frame.current)
      return listenToYouTubeClock(frame.current, embed, report);
  }, [embed, frameKey, withClock]);

  return (
    <iframe
      key={frameKey}
      id={withClock ? id : undefined}
      ref={frame}
      className={className}
      src={url.href}
      title={m.reader_official_player()}
      allow="autoplay; fullscreen; picture-in-picture; encrypted-media"
      allowFullScreen
      referrerPolicy="strict-origin-when-cross-origin"
    />
  );
}

interface Playback {
  sourceUrl: string;
  replay?: OfficialReplay;
  load: number;
}

interface ClockSample {
  videoId?: string;
  timeMs: number | null;
}
const emptyClock: ClockSample = { timeMs: null };

export function ReaderOfficialVideo({
  mediaIndex,
  replay,
  onTime,
  onSourceChange,
  scrollOnReplay = true,
}: {
  mediaIndex: ReaderMediaIndex;
  replay?: OfficialReplay;
  onTime?: (timeMs: number | null) => void;
  onSourceChange?: (sourceUrl: string) => void;
  scrollOnReplay?: boolean;
}) {
  const { canonicalUrl, officialPlayback, platformId } = mediaIndex;
  const playlist = officialPlayback ? mediaIndex.playlist : undefined;
  const [playback, setPlayback] = useState<Playback>({
    sourceUrl: canonicalUrl,
    load: 0,
  });
  const [clock, setClock] = useState(emptyClock);
  const frame = useRef<HTMLDivElement>(null);
  const saved = useMemo(
    () =>
      officialPlayback
        ? officialVideoEmbed(canonicalUrl, platformId)
        : undefined,
    [canonicalUrl, officialPlayback, platformId],
  );
  const embed = useMemo(
    () =>
      officialPlayback
        ? officialVideoEmbed(playback.sourceUrl, platformId)
        : undefined,
    [officialPlayback, playback.sourceUrl, platformId],
  );

  const change = useCallback((sourceUrl: string, cue?: OfficialReplay) => {
    setClock(emptyClock);
    setPlayback((last) => ({ sourceUrl, replay: cue, load: last.load + 1 }));
  }, []);
  const { sourceUrl: cueUrl, startMs, revision } = replay ?? {};
  useEffect(() => {
    if (
      !officialPlayback ||
      cueUrl !== canonicalUrl ||
      startMs === undefined ||
      !Number.isFinite(startMs) ||
      startMs < 0 ||
      revision === undefined
    )
      return;
    change(
      cueUrl,
      saved ? { sourceUrl: cueUrl, startMs, revision } : undefined,
    );
    if (saved && scrollOnReplay)
      frame.current?.scrollIntoView({ block: "nearest" });
  }, [
    canonicalUrl,
    change,
    cueUrl,
    officialPlayback,
    revision,
    saved,
    scrollOnReplay,
    startMs,
  ]);

  // The iframe can advance on its own. Keep the selector and source link in
  // step with it without reloading the iframe in the middle of playback.
  const observedId = clock.videoId;
  const sourceUrl = useMemo(() => {
    if (!observedId || observedId === embed?.videoId) return playback.sourceUrl;
    const watchUrl = `https://www.youtube.com/watch?v=${observedId}`;
    const entry = playlist?.entries.find((entry) =>
      episodeResultMatches(playlist, entry, {
        sourceUrl: watchUrl,
        platform: platformId,
      }),
    );
    return entry?.sourceUrl ?? watchUrl;
  }, [observedId, embed, playback.sourceUrl, playlist, platformId]);
  const selected = useMemo(() => {
    if (!playlist) return;
    const actual = { sourceUrl, platform: platformId };
    return (
      playlist.entries.find((entry) => entry.sourceUrl === sourceUrl) ??
      playlist.entries.find(
        (entry) =>
          entry.id === playlist.selectedId &&
          episodeResultMatches(playlist, entry, actual),
      ) ??
      playlist.entries.find((entry) =>
        episodeResultMatches(playlist, entry, actual),
      )
    );
  }, [playlist, platformId, sourceUrl]);
  const identity =
    playlist &&
    selected &&
    episodeResultMatches(playlist, selected, {
      sourceUrl: canonicalUrl,
      platform: platformId,
    })
      ? canonicalUrl
      : sourceUrl;
  const timeMs =
    observedId && observedId === saved?.videoId ? clock.timeMs : null;
  const reportSource = useEffectEvent((url: string) => onSourceChange?.(url));
  const reportTime = useEffectEvent((ms: number | null) => onTime?.(ms));
  useLayoutEffect(() => {
    reportSource(identity);
  }, [identity]);
  useLayoutEffect(() => {
    reportTime(timeMs);
  }, [identity, playback, timeMs]);
  const reportClock: YouTubeClockListener = (videoId, ms) => {
    const timeMs = videoId && videoId === saved?.videoId ? ms : null;
    setClock((last) =>
      last.videoId === videoId && last.timeMs === timeMs
        ? last
        : { videoId, timeMs },
    );
  };

  const selectedIndex =
    selected && playlist ? playlist.entries.indexOf(selected) : -1;
  const previous = playlist?.entries
    .slice(0, Math.max(0, selectedIndex))
    .reverse()
    .find((entry) => !entry.unavailable);
  const next = playlist?.entries
    .slice(selectedIndex + 1)
    .find((entry) => !entry.unavailable);
  return (
    <figure
      className="reader-media-figure reader-official-video"
      data-reader-media="official"
    >
      {playlist && (
        <div className="reader-episode-controls">
          <button
            type="button"
            className="reader-media-action-btn"
            disabled={!previous}
            onClick={() => previous && change(previous.sourceUrl)}
          >
            {m.reader_episode_previous()}
          </button>
          <label>
            {m.reader_episode_select()}
            <select
              aria-label={m.reader_episode_select()}
              value={selected?.id || ""}
              onChange={(event) => {
                const entry = playlist.entries.find(
                  (entry) => entry.id === event.target.value,
                );
                if (entry && !entry.unavailable) change(entry.sourceUrl);
              }}
            >
              {!selected && (
                <option value="">{m.reader_episode_choose()}</option>
              )}
              {playlist.entries.map((entry) => (
                <option
                  key={entry.id}
                  value={entry.id}
                  disabled={entry.unavailable}
                >
                  {entry.index}. {entry.title}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="reader-media-action-btn"
            disabled={!next}
            onClick={() => next && change(next.sourceUrl)}
          >
            {m.reader_episode_next()}
          </button>
        </div>
      )}
      {embed && (
        <div
          ref={frame}
          className="reader-video-frame"
          style={{ aspectRatio: "16 / 9" }}
        >
          <OfficialVideoFrame
            key={playback.load}
            embed={embed}
            replay={playback.replay}
            onClock={onTime || onSourceChange ? reportClock : undefined}
            className="reader-video-iframe"
          />
        </div>
      )}
      <figcaption className="reader-media-caption">
        {m.reader_official_player_notice()}{" "}
        {/^https?:\/\//i.test(sourceUrl) && (
          <a href={sourceUrl} target="_blank" rel="noopener noreferrer">
            {m.reader_media_open_original()}
          </a>
        )}
      </figcaption>
    </figure>
  );
}
