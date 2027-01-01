import { useEffect, useRef, useState } from "react";
import * as m from "../../../paraglide/messages.js";
import type { OfficialVideoEmbed } from "../reader/official-video";
import {
  OfficialVideoFrame,
  type OfficialReplay,
} from "../reader/ReaderOfficialVideo";
import type { LocalBoardMedia } from "./context";

/** Nothing is layered over the player: only native/platform playback controls. */
export function BoardPlayer({
  embed,
  replay,
  localMedia,
}: {
  embed?: OfficialVideoEmbed;
  replay?: OfficialReplay;
  localMedia?: LocalBoardMedia;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const player = video.current;
    if (!player || !replay || !localMedia) return;
    const seek = () => {
      player.currentTime = Math.min(
        replay.startMs / 1000,
        Number.isFinite(player.duration)
          ? player.duration
          : replay.startMs / 1000,
      );
      void player.play().catch(() => {});
    };
    if (player.readyState >= 1) seek();
    else player.addEventListener("loadedmetadata", seek, { once: true });
    return () => player.removeEventListener("loadedmetadata", seek);
  }, [replay, localMedia]);
  return (
    <div className="wb-player nodrag nopan nowheel" aria-label={m.wb_player()}>
      {localMedia ? (
        <video
          ref={video}
          src={localMedia.videoUrl}
          poster={localMedia.posterUrl}
          controls
          playsInline
          preload="metadata"
          aria-label={m.wb_player()}
          onError={() => setFailed(true)}
        />
      ) : (
        embed && <OfficialVideoFrame embed={embed} replay={replay} />
      )}
      {failed && (
        <p className="wb-media-error" role="alert">
          {m.wb_video_failed()}
        </p>
      )}
    </div>
  );
}
