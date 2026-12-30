import { useEffect, useRef, useState } from "react";
import * as m from "../../../paraglide/messages.js";
import type { ReaderMediaIndex } from "./media";
import { officialReplayUrl, officialVideoEmbed } from "./official-video";

export interface OfficialReplay {
  sourceUrl: string;
  startMs: number;
  revision: number;
}

export function ReaderOfficialVideo({
  mediaIndex,
  metadata,
  replay,
}: {
  mediaIndex: ReaderMediaIndex;
  metadata?: Record<string, unknown>;
  replay?: OfficialReplay;
}) {
  const playlist = mediaIndex.playlist;
  const initial = playlist?.entries.find(
    (entry) => entry.id === playlist.selectedId,
  );
  const [sourceUrl, setSourceUrl] = useState(
    initial?.sourceUrl || mediaIndex.canonicalUrl,
  );
  const [start, setStart] = useState<number | undefined>();
  const frame = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (
      !replay ||
      !officialVideoEmbed(replay.sourceUrl, mediaIndex.platformId, metadata)
    )
      return;
    setSourceUrl(replay.sourceUrl);
    setStart(replay.startMs);
    frame.current?.scrollIntoView({ block: "nearest" });
  }, [replay]);
  const original =
    sourceUrl === mediaIndex.canonicalUrl || sourceUrl === initial?.sourceUrl;
  const embed = officialVideoEmbed(
    sourceUrl,
    mediaIndex.platformId,
    original ? metadata : undefined,
  );
  const selected = playlist?.entries.find(
    (entry) => entry.sourceUrl === sourceUrl,
  );
  const selectedIndex =
    selected && playlist ? playlist.entries.indexOf(selected) : -1;
  const previous = playlist?.entries
    .slice(0, Math.max(0, selectedIndex))
    .reverse()
    .find((entry) => !entry.unavailable);
  const next = playlist?.entries
    .slice(selectedIndex + 1)
    .find((entry) => !entry.unavailable);
  const change = (url: string) => {
    setSourceUrl(url);
    setStart(undefined);
  };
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
      {embed ? (
        <div
          ref={frame}
          className="reader-video-frame"
          style={{ aspectRatio: "16 / 9" }}
        >
          <iframe
            key={`${sourceUrl}:${start}:${replay?.revision || 0}`}
            className="reader-video-iframe"
            src={
              start === undefined
                ? embed.embedUrl
                : officialReplayUrl(embed, start)
            }
            title={m.reader_official_player()}
            allow="autoplay; fullscreen; picture-in-picture; encrypted-media"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
          />
        </div>
      ) : null}
      <figcaption className="reader-media-caption">
        {m.reader_official_player_notice()}{" "}
        <a href={sourceUrl} target="_blank" rel="noopener noreferrer">
          {m.reader_media_open_original()}
        </a>
      </figcaption>
    </figure>
  );
}
