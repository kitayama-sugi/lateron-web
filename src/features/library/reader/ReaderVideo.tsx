import { ReaderArtPlayer } from "./ReaderArtPlayer";
import {
  AlertCircle,
  ExternalLink,
  Film,
  MonitorPlay,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import * as m from "../../../paraglide/messages.js";
import {
  formatDurationMs,
  isHlsSource,
  isReaderVideoAnimation,
  resolveAspectRatio,
  type ReaderEmbedSource,
  type ReaderMediaResource,
  type ReaderVideoSource,
} from "./media";
import { orderByPlaybackSupport, qualityLabel } from "./videoQuality";
import { ReaderVideoFallback } from "./videoFallback";


type PlayerMode = "poster" | "direct" | "embed" | "error";

interface ReaderVideoProps {
  media?: ReaderMediaResource;
  sources: ReaderVideoSource[];
  posterUrl?: string;
  embed?: ReaderEmbedSource;
  canonicalUrl: string;
  caption?: string;
  initialPosition?: number;
  onPositionChange?: (position: number) => void;
  preloadEpisode?: boolean;
  onPlaybackReady?: () => void;
  onPlaybackFailure?: () => void;
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function resolveDirectVideoOpenUrl(url?: string): string | undefined {
  if (!url) return undefined;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return undefined;
    }
    return parsed.toString();
  } catch {
    return undefined;
  }
}

export function pickDirectVideoOpenUrl(
  sources: readonly ReaderVideoSource[],
  activeSource?: ReaderVideoSource,
): string | undefined {
  const candidates = activeSource ? [activeSource, ...sources] : sources;
  const seen = new Set<string>();
  for (const source of candidates) {
    if (source.isExpired || source.hasSplitAudio || isHlsSource(source)) {
      continue;
    }
    const openUrl = resolveDirectVideoOpenUrl(source.url);
    if (!openUrl || seen.has(openUrl)) continue;
    seen.add(openUrl);
    return openUrl;
  }
  return undefined;
}

export function ReaderVideo({
  media,
  sources,
  posterUrl,
  embed,
  canonicalUrl,
  caption,
  initialPosition = 0,
  onPositionChange,
  preloadEpisode = false,
  onPlaybackReady,
  onPlaybackFailure,
}: ReaderVideoProps) {
  const isAnimation = Boolean(media && isReaderVideoAnimation(media));
  const initialAspect = media ? resolveAspectRatio(media, 16 / 9) : 16 / 9;
  const durationLabel = formatDurationMs(
    sources[0]?.variant.durationMs ?? media?.variants[0]?.durationMs,
  );

  const availableSources = useMemo(
    () => {
      const playable = sources.filter(source => !source.isExpired);
      if (typeof document === "undefined") return playable;
      const probe = document.createElement("video");
      return orderByPlaybackSupport(playable, type => probe.canPlayType(type));
    },
    [sources],
  );
  const allExpired = sources.length > 0 && availableSources.length === 0;
  const hasDirect = availableSources.length > 0;

  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const userPausedRef = useRef(false);
  const programmaticPauseRef = useRef(false);
  const inViewRef = useRef(false);

  const [mode, setMode] = useState<PlayerMode>("poster");
  const [sourceIndex, setSourceIndex] = useState(0);
  const [aspectRatio, setAspectRatio] = useState(initialAspect);
  const [posterFailed, setPosterFailed] = useState(false);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [animationPlaying, setAnimationPlaying] = useState(false);
  const [videoMuted, setVideoMuted] = useState(true);
  const resumeAt = useRef(initialPosition);
  const [subtitleId, setSubtitleId] = useState("");
  const [playbackNotice, setPlaybackNotice] = useState("");
  const fallback = useRef(new ReaderVideoFallback());
  const sourceIndexRef = useRef(sourceIndex);
  const sourcesRef = useRef(availableSources);
  const onPlaybackReadyRef = useRef(onPlaybackReady);
  onPlaybackReadyRef.current = onPlaybackReady;
  sourceIndexRef.current = sourceIndex;
  sourcesRef.current = availableSources;
  const formats = useMemo(
    () => Array.from(new Set(availableSources.map(source => source.variant))),
    [availableSources],
  );
  const rememberPosition = useCallback(() => {
    const video = videoRef.current;
    if (video && video.readyState >= 2 && !video.error) {
      resumeAt.current = video.currentTime;
      setPlaybackRate(video.playbackRate);
    }
  }, []);
  const changeFormat = useCallback((label: string) => {
    const next = availableSources.findIndex(source => qualityLabel(source.variant) === label);
    if (next < 0) return false;
    const candidate = fallback.current.select(availableSources, next);
    if (candidate === null) { setPlaybackNotice(m.reader_media_format_unavailable()); return false; }
    rememberPosition();
    setPlaybackNotice("");
    setSourceIndex(candidate);
    return true;
  }, [availableSources, rememberPosition]);

  const activeSource = availableSources[sourceIndex] ?? availableSources[0];
  const activeUrl = activeSource?.url;
  const activeIsHls = Boolean(activeSource && isHlsSource(activeSource));
  const activeAudioUrl = activeSource?.audio?.url;
  const sourceKey = useMemo(
    () =>
      availableSources
        .map((source) => `${source.url}|${source.audio?.url ?? ""}`)
        .join("\n"),
    [availableSources],
  );

  // Reset state if media / sources identity changes (e.g. article switched).
  useEffect(() => {
    resumeAt.current = initialPosition;
    fallback.current.reset();
    setPlaybackNotice("");
    setSubtitleId("");
    setSourceIndex(0);
    setPosterFailed(false);
    setAspectRatio(initialAspect);
    setPlaybackRate(1);
    setVideoMuted(true);
    setMode("poster");
    setAnimationPlaying(false);
    userPausedRef.current = false;
    programmaticPauseRef.current = false;
  }, [sourceKey, initialAspect, isAnimation, initialPosition]);

  useEffect(() => {
    if (preloadEpisode && hasDirect) setMode("direct");
  }, [preloadEpisode, hasDirect, sourceKey]);
  useEffect(() => {
    if (mode === "error") onPlaybackFailure?.();
  }, [mode, onPlaybackFailure]);


  const handleSourceError = useCallback((expected: ReaderVideoSource, kind: "video" | "audio") => {
    const current = sourceIndexRef.current;
    const sources = sourcesRef.current;
    if (sources[current] !== expected) return; // Ignore stale events from a detached stream.
    const result = fallback.current.fail(sources, current, kind);
    if (!result) return;
    rememberPosition();
    if (result.next !== null) {
      if (result.restored) setPlaybackNotice(m.reader_media_format_fallback());
      setSourceIndex(result.next);
      return;
    }
    setPlaybackNotice(m.reader_media_format_unavailable());
    setMode("error");
    setAnimationPlaying(false);
  }, [rememberPosition]);

  const markSourceReady = useCallback((expected: ReaderVideoSource) => {
    const current = sourceIndexRef.current;
    if (sourcesRef.current[current] !== expected) return;
    const video = videoRef.current;
    const audio = audioRef.current;
    if (video && video.readyState >= 2 && !video.error &&
      (!expected.audio || (audio && audio.readyState >= 2 && !audio.error && !audio.paused))) {
      fallback.current.ready(current);
      if (!video.paused) onPlaybackReadyRef.current?.();
    }
  }, []);

  // Attach direct or HLS stream to <video>.
  useEffect(() => {
    if (mode !== "direct" || !activeUrl) return;
    const video = videoRef.current;
    if (!video) return;
    let cancelled = false;
    let hlsInstance: { destroy(): void } | null = null;

    const restore = () => {
      if (resumeAt.current > 0) {
        video.currentTime = Math.min(resumeAt.current, video.duration || Infinity);
        resumeAt.current = 0;
      }
      video.playbackRate = playbackRate;
    };
    video.addEventListener("loadedmetadata", restore);
    video.muted = videoMuted;
    const tryPlay = () => {
      if (cancelled || userPausedRef.current) return;
      video.playbackRate = playbackRate;
      const playPromise = video.play();
      if (playPromise && typeof playPromise.catch === "function") {
        playPromise.catch(() => {
          if (cancelled) return;
          if (!video.muted) {
            video.muted = true;
            setVideoMuted(true);
            void video.play().catch(() => {});
          }
        });
      }
    };

    const attach = async () => {
      if (activeIsHls) {
        const canNativeHls =
          video.canPlayType("application/vnd.apple.mpegurl") !== "" ||
          video.canPlayType("application/x-mpegurl") !== "";
        if (canNativeHls) {
          video.src = activeUrl;
          tryPlay();
          return;
        }
        try {
          const mod = await import("hls.js");
          if (cancelled) return;
          const Hls = mod.default;
          if (Hls && Hls.isSupported()) {
            const hls = new Hls({
              enableWorker: true,
              lowLatencyMode: false,
            });
            hlsInstance = hls;
            hls.on(Hls.Events.ERROR, (_event, data) => {
              if (data.fatal && !cancelled) {
                hls.destroy();
                hlsInstance = null;
                handleSourceError(activeSource!, "video");
              }
            });
            hls.loadSource(activeUrl);
            hls.attachMedia(video);
            hls.on(Hls.Events.MANIFEST_PARSED, () => {
              tryPlay();
            });
            return;
          }
        } catch {
          if (!cancelled) handleSourceError(activeSource!, "video");
          return;
        }
        handleSourceError(activeSource!, "video");
        return;
      }

      video.src = activeUrl;
      tryPlay();
    };

    void attach();

    return () => {
      cancelled = true;
      video.removeEventListener("loadedmetadata", restore);
      if (hlsInstance) {
        hlsInstance.destroy();
        hlsInstance = null;
      }
      programmaticPauseRef.current = true;
      video.pause();
      video.removeAttribute("src");
      video.load();
    };
  }, [activeIsHls, activeUrl, handleSourceError, mode]);

  // Synchronize optional separate DASH audio track with <video>.
  useEffect(() => {
    if (mode !== "direct" || !activeAudioUrl) return;
    const video = videoRef.current;
    const audio = audioRef.current;
    if (!video || !audio) return;

    audio.src = activeAudioUrl;
    audio.playbackRate = video.playbackRate;
    audio.muted = video.muted;
    audio.volume = video.volume;

    const syncPlay = () => {
      if (audio.readyState === 0 || video.paused) return;
      if (audio.paused || Math.abs(audio.currentTime - video.currentTime) > 0.35) {
        audio.currentTime = video.currentTime;
      }
      audio.playbackRate = video.playbackRate;
      if (audio.paused) void audio.play().catch(() => {});
    };
    const syncPause = () => {
      audio.pause();
    };
    const syncSeek = () => {
      audio.currentTime = video.currentTime;
    };
    const syncTime = () => {
      if (!audio.paused && Math.abs(audio.currentTime - video.currentTime) > 0.35) {
        audio.currentTime = video.currentTime;
      }
    };
    const syncRate = () => {
      audio.playbackRate = video.playbackRate;
    };
    const syncVolume = () => {
      audio.muted = video.muted;
      audio.volume = video.volume;
      if (!video.paused && !video.muted && audio.paused) {
        audio.currentTime = video.currentTime;
        void audio.play().catch(() => {});
      }
    };
    const onAudioReady = () => {
      if (!video.paused) syncPlay();
    };
    const onAudioPlaying = () => markSourceReady(activeSource!);
    const onAudioError = () => handleSourceError(activeSource!, "audio");
    video.addEventListener("playing", syncPlay);
    video.addEventListener("waiting", syncPause);
    video.addEventListener("ended", syncPause);
    audio.addEventListener("error", onAudioError);
    audio.addEventListener("loadedmetadata", onAudioReady);
    audio.addEventListener("canplay", onAudioReady);
    audio.addEventListener("playing", onAudioPlaying);
    video.addEventListener("pause", syncPause);
    video.addEventListener("seeking", syncSeek);
    video.addEventListener("timeupdate", syncTime);
    video.addEventListener("ratechange", syncRate);
    video.addEventListener("volumechange", syncVolume);

    return () => {
      video.removeEventListener("playing", syncPlay);
      video.removeEventListener("waiting", syncPause);
      video.removeEventListener("ended", syncPause);
      audio.removeEventListener("error", onAudioError);
      audio.removeEventListener("loadedmetadata", onAudioReady);
      audio.removeEventListener("canplay", onAudioReady);
      audio.removeEventListener("playing", onAudioPlaying);
      video.removeEventListener("pause", syncPause);
      video.removeEventListener("seeking", syncSeek);
      video.removeEventListener("timeupdate", syncTime);
      video.removeEventListener("ratechange", syncRate);
      video.removeEventListener("volumechange", syncVolume);
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
    };
  }, [activeAudioUrl, activeUrl, activeSource, handleSourceError, markSourceReady, mode]);

  // Update playback rate cleanly when toggled.
  useEffect(() => {
    const video = videoRef.current;
    if (video) video.playbackRate = playbackRate;
    const audio = audioRef.current;
    if (audio) audio.playbackRate = playbackRate;
  }, [playbackRate]);

  // Keep mute flag synchronized with the <video> element.
  useEffect(() => {
    const video = videoRef.current;
    if (video && video.muted !== videoMuted) {
      video.muted = videoMuted;
    }
  }, [videoMuted]);

  // Auto-play when scrolled into view and pause when scrolled out or hidden.
  useEffect(() => {
    if (!hasDirect || preloadEpisode) return;
    const container = containerRef.current;
    if (!container) return;

    const pauseForScroll = () => {
      const video = videoRef.current;
      if (!video || video.paused) return;
      programmaticPauseRef.current = true;
      video.pause();
      if (isAnimation) setAnimationPlaying(false);
    };

    const playForScroll = () => {
      if (prefersReducedMotion() || userPausedRef.current) return;
      if (mode === "error" || mode === "embed") return;
      if (mode === "poster") {
        setVideoMuted(true);
        setMode("direct");
        if (isAnimation) setAnimationPlaying(true);
        return;
      }
      const video = videoRef.current;
      if (!video || !video.paused || video.ended) return;
      const promise = video.play();
      if (promise && typeof promise.catch === "function") {
        promise.catch(() => {
          if (!video.muted) {
            video.muted = true;
            setVideoMuted(true);
            void video.play().catch(() => {});
          }
        });
      }
      if (isAnimation) setAnimationPlaying(true);
    };

    let observer: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== "undefined") {
      observer = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (!entry) return;
          const viewportH =
            typeof window !== "undefined" ? window.innerHeight || 800 : 800;
          const visibleEnough =
            entry.isIntersecting &&
            (entry.intersectionRatio >= 0.35 ||
              entry.boundingClientRect.height > viewportH * 0.75);
          if (visibleEnough) {
            inViewRef.current = true;
            if (typeof document === "undefined" || !document.hidden) {
              playForScroll();
            }
          } else if (!entry.isIntersecting || entry.intersectionRatio < 0.05) {
            inViewRef.current = false;
            pauseForScroll();
          }
        },
        { threshold: [0, 0.05, 0.35, 0.5] },
      );
      observer.observe(container);
    }

    const onVisibility = () => {
      if (document.hidden) {
        pauseForScroll();
      } else if (inViewRef.current) {
        playForScroll();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      observer?.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [hasDirect, isAnimation, mode, preloadEpisode]);

  const startPlayback = () => {
    userPausedRef.current = false;
    if (hasDirect) {
      const next = fallback.current.select(availableSources, 0);
      if (next === null) { setMode("error"); return; }
      setSourceIndex(next);
      if (!isAnimation) setVideoMuted(false);
      setMode("direct");
      if (isAnimation) setAnimationPlaying(true);
      return;
    }
    if (embed) {
      setMode("embed");
      return;
    }
    setMode("error");
  };

  const retryDirect = () => {
    userPausedRef.current = false;
    if (!hasDirect) {
      setMode(embed ? "embed" : "error");
      return;
    }
    const formatIndex = formats.indexOf(activeSource!.variant);
    for (let offset = 1; offset <= formats.length; offset++) {
      const variant = formats[(formatIndex + offset) % formats.length];
      const next = fallback.current.select(availableSources, availableSources.findIndex(source => source.variant === variant));
      if (next === null) continue;
      setSourceIndex(next);
      setPlaybackNotice("");
      setMode("direct");
      return;
    }
    setPlaybackNotice(m.reader_media_format_unavailable());
  };

  useEffect(() => {
    const video = videoRef.current;
    if (mode !== "direct" || !video || isAnimation) return;
    const onPlay = () => { userPausedRef.current = false; };
    const onPause = () => {
      if (!programmaticPauseRef.current && !video.ended && !video.error && video.readyState > 0) {
        userPausedRef.current = true;
      }
      programmaticPauseRef.current = false;
    };
    const onVolume = () => setVideoMuted(video.muted);
    const onMetadata = () => {
      if (video.videoWidth && video.videoHeight)
        setAspectRatio(Math.min(2.6, Math.max(0.45, video.videoWidth / video.videoHeight)));
    };
    const onReady = () => {
      markSourceReady(activeSource!);
      if (video.readyState >= 2 && !video.error) onPositionChange?.(video.currentTime);
    };
    const onError = () => handleSourceError(activeSource!, "video");
    video.addEventListener("play", onPlay);
    video.addEventListener("pause", onPause);
    video.addEventListener("volumechange", onVolume);
    video.addEventListener("loadedmetadata", onMetadata);
    video.addEventListener("error", onError);
    video.addEventListener("playing", onReady);
    video.addEventListener("timeupdate", onReady);
    video.addEventListener("seeked", onReady);
    return () => {
      video.removeEventListener("play", onPlay);
      video.removeEventListener("pause", onPause);
      video.removeEventListener("volumechange", onVolume);
      video.removeEventListener("loadedmetadata", onMetadata);
      video.removeEventListener("error", onError);
      video.removeEventListener("playing", onReady);
      video.removeEventListener("timeupdate", onReady);
      video.removeEventListener("seeked", onReady);
    };
  }, [mode, isAnimation, activeSource, handleSourceError, markSourceReady, onPositionChange]);

  const toggleAnimationPlay = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      userPausedRef.current = false;
      void video.play().catch(() => {});
      setAnimationPlaying(true);
    } else {
      userPausedRef.current = true;
      programmaticPauseRef.current = true;
      video.pause();
      setAnimationPlaying(false);
    }
  };

  const toggleVideoMute = () => {
    const video = videoRef.current;
    const nextMuted = !videoMuted;
    setVideoMuted(nextMuted);
    if (video) {
      video.muted = nextMuted;
      if (!nextMuted && video.volume === 0) {
        video.volume = 1;
      }
    }
  };
  const directVideoOpenUrl = pickDirectVideoOpenUrl(
    availableSources,
    activeSource,
  );
  const showPosterImage = Boolean(posterUrl && !posterFailed);
  const errorText = allExpired
    ? m.reader_media_video_expired()
    : !hasDirect
      ? m.reader_media_video_unavailable()
      : m.reader_media_video_failed();

  return (
    <figure className="reader-media-figure" data-reader-media="video">
      <div
        className={`reader-video-frame ${isAnimation ? "is-animation" : ""}`}
        ref={containerRef}
        style={{ aspectRatio: String(aspectRatio) }}
      >
        {mode === "direct" && activeSource && (
          <>
            {isAnimation ? <video
              ref={videoRef}
              className="reader-video-element"
              poster={showPosterImage ? posterUrl : undefined}
              playsInline
              loop={isAnimation}
              muted={videoMuted}
              preload="metadata"
              onPlay={() => {
                userPausedRef.current = false;
                if (isAnimation) setAnimationPlaying(true);
              }}
              onPause={(event) => {
                if (programmaticPauseRef.current) {
                  programmaticPauseRef.current = false;
                  return;
                }
                if (!event.currentTarget.ended) {
                  userPausedRef.current = true;
                }
                if (isAnimation) setAnimationPlaying(false);
              }}
              onVolumeChange={(event) => {
                const target = event.currentTarget;
                setVideoMuted(target.muted || target.volume === 0);
              }}
              onLoadedMetadata={(event) => {
                const target = event.currentTarget;
                if (target.videoWidth > 0 && target.videoHeight > 0) {
                  const ratio = Math.min(
                    2.6,
                    Math.max(0.45, target.videoWidth / target.videoHeight),
                  );
                  setAspectRatio(ratio);
                }
              }}
              onError={() => handleSourceError(activeSource, "video")}
            /> : (
              <ReaderArtPlayer
                videoRef={videoRef}
                formats={formats}
                formatIndex={formats.indexOf(activeSource.variant)}
                onFormatChange={changeFormat}
                subtitles={media?.subtitles}
                subtitleId={subtitleId}
                onSubtitleChange={setSubtitleId}
              />
            )}
            {activeSource.audio && (
              <audio
                ref={audioRef}
                preload="metadata"
                className="reader-video-audio-track"
              />
            )}
            {isAnimation && (
              <div className="reader-animation-overlay">
                <span className="reader-media-pill">GIF</span>
                <div className="reader-animation-controls">
                  <button
                    type="button"
                    className="reader-media-icon-pill"
                    onClick={toggleAnimationPlay}
                    aria-label={
                      animationPlaying
                        ? m.reader_media_animation_pause()
                        : m.reader_media_animation_play()
                    }
                    title={
                      animationPlaying
                        ? m.reader_media_animation_pause()
                        : m.reader_media_animation_play()
                    }
                  >
                    {animationPlaying ? (
                      <Pause size={13} aria-hidden="true" />
                    ) : (
                      <Play size={13} aria-hidden="true" />
                    )}
                  </button>
                  {activeSource.variant.hasAudio && (
                    <button
                      type="button"
                      className="reader-media-icon-pill"
                      onClick={toggleVideoMute}
                      aria-label={
                        videoMuted
                          ? m.reader_media_unmute()
                          : m.reader_media_mute()
                      }
                      title={
                        videoMuted
                          ? m.reader_media_unmute()
                          : m.reader_media_mute()
                      }
                    >
                      {videoMuted ? (
                        <VolumeX size={13} aria-hidden="true" />
                      ) : (
                        <Volume2 size={13} aria-hidden="true" />
                      )}
                    </button>
                  )}
                </div>
              </div>
            )}
          </>
        )}

        {mode === "embed" && embed && (
          <iframe
            className="reader-video-iframe"
            src={embed.embedUrl}
            title={caption || embed.providerLabel}
            allow="autoplay; fullscreen; picture-in-picture; encrypted-media"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
          />
        )}

        {(mode === "poster" || mode === "error") && (
          <div className="reader-video-poster">
            {showPosterImage ? (
              <img
                src={posterUrl}
                alt={caption ?? ""}
                className="reader-video-poster-img"
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                onError={() => setPosterFailed(true)}
              />
            ) : (
              <div className="reader-video-poster-placeholder" aria-hidden="true">
                <Film size={34} />
              </div>
            )}
            <div className="reader-video-scrim" aria-hidden="true" />

            {mode === "poster" && (hasDirect || embed) && (
              <>
                <button
                  type="button"
                  className="reader-video-play-btn"
                  onClick={startPlayback}
                  aria-label={
                    !hasDirect && embed
                      ? m.reader_media_embed_hint({
                          provider: embed.providerLabel,
                        })
                      : m.reader_media_play_video()
                  }
                  title={
                    !hasDirect && embed
                      ? m.reader_media_embed_hint({
                          provider: embed.providerLabel,
                        })
                      : m.reader_media_play_video()
                  }
                >
                  <Play size={22} aria-hidden="true" />
                </button>
                {embed && !hasDirect && (
                  <span className="reader-video-badge is-top-left">
                    {embed.providerLabel}
                  </span>
                )}
                {durationLabel && (
                  <span className="reader-video-badge is-bottom-right">
                    {durationLabel}
                  </span>
                )}
              </>
            )}

            {(mode === "error" || (!hasDirect && !embed)) && (
              <div className="reader-video-error-card" role="status">
                <div className="reader-video-error-copy">
                  <AlertCircle size={16} aria-hidden="true" />
                  <span>{errorText}</span>
                </div>
                <div className="reader-video-error-actions">
                  {hasDirect && (
                    <button
                      type="button"
                      className="reader-media-action-btn"
                      onClick={retryDirect}
                    >
                      <RotateCcw size={13} aria-hidden="true" />
                      <span>{m.reader_media_retry()}</span>
                    </button>
                  )}
                  {embed && (
                    <button
                      type="button"
                      className="reader-media-action-btn is-primary"
                      onClick={() => setMode("embed")}
                    >
                      <MonitorPlay size={13} aria-hidden="true" />
                      <span>
                        {m.reader_media_use_embed({
                          provider: embed.providerLabel,
                        })}
                      </span>
                    </button>
                  )}
                  {directVideoOpenUrl && (
                    <a
                      className={`reader-media-action-btn ${!embed ? "is-primary" : ""}`}
                      href={directVideoOpenUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <ExternalLink size={13} aria-hidden="true" />
                      <span>{m.reader_media_open_video_link()}</span>
                    </a>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {playbackNotice && <p className="reader-media-caption" role="status">{playbackNotice}</p>}
      {Boolean(media?.rejectedFormats?.length) && (
        <details className="reader-media-caption">
          <summary>{m.reader_media_rejected_formats()}</summary>
          <ul>{media!.rejectedFormats!.map((format, index) => (
            <li key={index}>{format.qualityLabel || format.formatId}: {format.reason === "access_denied"
              ? m.reader_media_format_access_denied() : m.reader_media_format_unavailable()}</li>
          ))}</ul>
        </details>
      )}

      <figcaption className="reader-media-footer">
        <div className="reader-media-footer-left">
          {embed && mode !== "embed" && (
            <button
              type="button"
              className="reader-media-meta-btn"
              onClick={() => setMode("embed")}
            >
              <MonitorPlay size={13} aria-hidden="true" />
              <span>
                {m.reader_media_use_embed({ provider: embed.providerLabel })}
              </span>
            </button>
          )}
          {embed && mode === "embed" && hasDirect && (
            <button
              type="button"
              className="reader-media-meta-btn"
              onClick={() => setMode("direct")}
            >
              <Play size={13} aria-hidden="true" />
              <span>{m.reader_media_use_direct()}</span>
            </button>
          )}
          {caption && <span className="reader-media-caption">{caption}</span>}
        </div>
        <a
          className="reader-media-origin-link"
          href={canonicalUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          <ExternalLink size={12} aria-hidden="true" />
          <span>{m.reader_media_open_original()}</span>
        </a>
      </figcaption>
    </figure>
  );
}
