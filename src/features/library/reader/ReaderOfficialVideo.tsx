import { episodeResultMatches } from "./episodes";
import { useEffect, useRef, useState } from "react";
import * as m from "../../../paraglide/messages.js";
import type { ReaderMediaIndex } from "./media";
import {
  officialReplayUrl,
  officialVideoEmbed,
  type OfficialVideoEmbed,
} from "./official-video";

export interface OfficialReplay {
  sourceUrl: string;
  startMs: number;
  revision: number;
}

export function OfficialVideoFrame({
  embed,
  replay,
  className,
}: {
  embed: OfficialVideoEmbed;
  replay?: OfficialReplay;
  className?: string;
}) {
  return (
    <iframe
      key={`${embed.embedUrl}:${replay?.revision ?? 0}`}
      className={className}
      src={replay ? officialReplayUrl(embed, replay.startMs) : embed.embedUrl}
      title={m.reader_official_player()}
      allow="autoplay; fullscreen; picture-in-picture; encrypted-media"
      allowFullScreen
      referrerPolicy="strict-origin-when-cross-origin"
    />
  );
}

export function ReaderOfficialVideo({
  mediaIndex,
  replay,
}: {
  mediaIndex: ReaderMediaIndex;
  replay?: OfficialReplay;
}) {
  const playlist = mediaIndex.playlist;
  const [selectedUrl, setSelectedUrl] = useState(mediaIndex.canonicalUrl);
  const [playingCue, setPlayingCue] = useState<OfficialReplay>();
  const sourceUrl = playingCue?.sourceUrl ?? selectedUrl;
  const frame = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (
      !replay ||
      replay.sourceUrl !== mediaIndex.canonicalUrl ||
      !officialVideoEmbed(replay.sourceUrl, mediaIndex.platformId)
    )
      return;
    setPlayingCue(replay);
    frame.current?.scrollIntoView({ block: "nearest" });
  }, [replay, mediaIndex.canonicalUrl, mediaIndex.platformId]);
  const embed = officialVideoEmbed(sourceUrl, mediaIndex.platformId);
  const selected = playlist?.entries.find((entry) => entry.sourceUrl === sourceUrl) ??
    playlist?.entries.find((entry) => entry.id === playlist.selectedId &&
      episodeResultMatches(playlist, entry, { sourceUrl, platform: mediaIndex.platformId }));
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
    setSelectedUrl(url);
    setPlayingCue(undefined);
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
          <OfficialVideoFrame
            embed={embed}
            replay={playingCue}
            className="reader-video-iframe"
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
