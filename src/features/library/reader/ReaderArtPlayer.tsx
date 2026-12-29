import Artplayer from "artplayer";
import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { getLocale } from "../../../lib/i18n";
import * as m from "../../../paraglide/messages.js";
import { loadSubtitleVtt, type ReaderSubtitle } from "./subtitles";

interface Props {
  videoRef: RefObject<HTMLVideoElement | null>;
  subtitle?: ReaderSubtitle;
}

export function ReaderArtPlayer({ videoRef, subtitle }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const player = useRef<Artplayer | null>(null);

  useLayoutEffect(() => {
    if (!container.current) return;
    // ReaderVideo attaches the selected stream (native or HLS) to this element.
    const art = new Artplayer({
      container: container.current, url: "", lang: getLocale() === "zh" ? "zh-cn" : "en",
      setting: true, playbackRate: true, pip: true, fullscreen: true, playsInline: true,
      moreVideoAttr: { preload: "metadata" },
    });
    // ReaderVideo retries the saved backup URLs, including paired audio streams.
    art.off("video:error");
    videoRef.current = art.video;
    player.current = art;
    return () => {
      player.current = null;
      videoRef.current = null;
      art.destroy();
    };
  }, [videoRef]);

  useEffect(() => {
    const art = player.current;
    if (!art || !subtitle) return;
    const controller = new AbortController();
    const track = document.createElement("track");
    let url: string | undefined;
    void loadSubtitleVtt(subtitle, controller.signal).then(vtt => {
      if (controller.signal.aborted) return;
      url = URL.createObjectURL(new Blob([vtt], { type: "text/vtt" }));
      track.kind = "subtitles";
      track.label = subtitle.label;
      track.srclang = subtitle.language;
      track.src = url;
      art.video.append(track);
      track.track.mode = "showing";
    }).catch(() => {
      if (!controller.signal.aborted) art.notice.show = m.reader_media_subtitles_failed();
    });
    return () => {
      controller.abort();
      track.remove();
      if (url) URL.revokeObjectURL(url);
    };
  }, [subtitle]);

  return <div ref={container} className="reader-video-element" />;
}
