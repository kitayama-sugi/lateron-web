import Artplayer from "artplayer";
import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import { qualityLabel } from "./videoQuality";
import type { ReaderMediaVariant } from "./media";
import { getLocale } from "../../../lib/i18n";
import * as m from "../../../paraglide/messages.js";
import { loadSubtitleVtt, type ReaderSubtitle } from "./subtitles";

interface Props {
  videoRef: RefObject<HTMLVideoElement | null>;
  formats: readonly ReaderMediaVariant[];
  formatIndex: number;
  onFormatChange: (index: string) => void | boolean;
  subtitles?: readonly ReaderSubtitle[];
  subtitleId: string;
  onSubtitleChange: (id: string) => void;
}

interface Choice {
  value: string;
  label: string;
}

function syncMenuSelection(art: Artplayer, name: string, selected: string) {
  const menu = art.setting.find(name);
  if (!menu?.selector) return "";
  for (const item of menu.selector) {
    item.default = item.value === selected;
    item.$item?.classList.toggle("art-current", item.default);
    if (item.default) menu.tooltip = item.html;
  }
  return menu.tooltip || "";
}

function usePlayerMenu(
  player: RefObject<Artplayer | null>,
  name: string,
  title: string,
  choices: Choice[],
  selected: string,
  onSelect: (value: string) => void | boolean,
) {
  const current = useRef(selected);
  current.current = selected;
  useLayoutEffect(() => {
    const art = player.current;
    if (!art || choices.length < 2) return;
    art.setting.add({
      name,
      html: title,
      selector: choices.map(({ value, label }) => {
        const text = document.createElement("span");
        text.textContent = label;
        return { value, html: text.innerHTML };
      }),
      onSelect(item) {
        if (onSelect(item.value) === false) return syncMenuSelection(art, name, current.current);
        return item.html;
      },
    });
    return () => {
      if (!art.isDestroy) art.setting.remove(name);
    };
  }, [player, name, title, choices, onSelect]);

  useLayoutEffect(() => {
    const art = player.current;
    if (art) syncMenuSelection(art, name, selected);
  }, [player, name, choices, selected, title, onSelect]);
}

export function ReaderArtPlayer({
  videoRef, formats, formatIndex, onFormatChange, subtitles, subtitleId, onSubtitleChange,
}: Props) {
  const subtitle = subtitles?.find(track => track.id === subtitleId);
  const formatChoices = useMemo(() => {
    const labels = new Set(formats.map(qualityLabel));
    return Array.from(labels).flatMap(label => label ? [{ value: label, label }] : []);
  }, [formats]);
  const selected = formats[formatIndex];
  const selectedQuality = selected && qualityLabel(selected);
  const subtitleChoices = useMemo(() => [
    { value: "", label: m.reader_media_subtitles_off() },
    ...(subtitles ?? []).map(track => ({ value: track.id, label: track.label })),
  ], [subtitles]);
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

  usePlayerMenu(player, "reader-format", m.reader_media_format(), formatChoices, selectedQuality ?? "", onFormatChange);
  usePlayerMenu(player, "reader-subtitles", m.reader_media_subtitles(), subtitleChoices, subtitleId, onSubtitleChange);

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
