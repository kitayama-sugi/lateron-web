import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  type RefObject,
  type SyntheticEvent,
} from "react";
import * as m from "../../../paraglide/messages.js";
import {
  ReaderOfficialVideo,
  type OfficialReplay,
} from "./ReaderOfficialVideo";
import type { ReaderMediaIndex } from "./media";

export interface StudyPlayerProps {
  mediaIndex: ReaderMediaIndex;
  localMedia?: { videoUrl: string; posterUrl?: string };
  replay?: OfficialReplay;
  onTime: (ms: number | null) => void;
  onSourceChange: (sourceUrl: string) => void;
  videoRef: RefObject<HTMLVideoElement | null>;
}

export function StudyPlayer({
  mediaIndex,
  localMedia,
  replay,
  onTime,
  onSourceChange,
  videoRef,
}: StudyPlayerProps) {
  const { canonicalUrl } = mediaIndex;
  const videoUrl = localMedia?.videoUrl;
  const resetLocal = useEffectEvent(() => {
    onSourceChange(canonicalUrl);
    onTime(null);
  });
  useLayoutEffect(() => {
    if (videoUrl !== undefined) resetLocal();
  }, [canonicalUrl, videoUrl]);

  const { sourceUrl, startMs, revision } = replay ?? {};
  useEffect(() => {
    const video = videoRef.current;
    if (
      !video ||
      videoUrl === undefined ||
      sourceUrl !== canonicalUrl ||
      startMs === undefined ||
      !Number.isFinite(startMs) ||
      startMs < 0
    )
      return;
    const seconds = startMs / 1000;
    const seek = () => {
      video.currentTime = Number.isFinite(video.duration)
        ? Math.min(seconds, video.duration)
        : seconds;
      void video.play().catch(() => {});
    };
    if (video.readyState >= video.HAVE_METADATA) seek();
    else video.addEventListener("loadedmetadata", seek, { once: true });
    return () => video.removeEventListener("loadedmetadata", seek);
  }, [canonicalUrl, videoUrl, sourceUrl, startMs, revision, videoRef]);

  function reportTime(event: SyntheticEvent<HTMLVideoElement>) {
    const video = event.currentTarget;
    const ms = Math.round(video.currentTime * 1000);
    onTime(
      !video.error &&
        video.readyState >= video.HAVE_METADATA &&
        Number.isSafeInteger(ms) &&
        ms >= 0
        ? ms
        : null,
    );
  }

  return (
    <div className="study-player">
      {localMedia ? (
        <video
          key={`${canonicalUrl}:${videoUrl}`}
          ref={videoRef}
          src={localMedia.videoUrl}
          poster={localMedia.posterUrl}
          controls
          playsInline
          preload="metadata"
          aria-label={m.study_player()}
          onLoadedMetadata={reportTime}
          onTimeUpdate={reportTime}
          onSeeking={reportTime}
          onSeeked={reportTime}
          onEmptied={() => onTime(null)}
          onError={() => onTime(null)}
        />
      ) : (
        <ReaderOfficialVideo
          key={canonicalUrl}
          mediaIndex={mediaIndex}
          replay={replay}
          scrollOnReplay={false}
          onTime={onTime}
          onSourceChange={onSourceChange}
        />
      )}
    </div>
  );
}
