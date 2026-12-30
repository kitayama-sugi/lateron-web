import {
  readReaderSubtitles,
  withoutSavedTranscript,
  type ReaderSubtitle,
} from "./subtitles";
import { readReaderPlaylist, type ReaderPlaylist } from "./episodes";
import { officialVideoEmbed } from "./official-video";

export type ReaderMediaKind =
  "image" | "video" | "audio" | "animation" | "livePhoto";

export type ReaderMediaProtocol = "http" | "hls" | "dash";

export interface ReaderMediaVariant {
  url: string;
  protocol: ReaderMediaProtocol;
  mimeType?: string;
  width?: number;
  height?: number;
  durationMs?: number;
  bitrate?: number;
  fps?: number;
  codecs?: string;
  qualityLabel?: string;
  formatId?: string;
  hasVideo: boolean;
  hasAudio: boolean;
  audioGroupId?: string;
  headers: Record<string, string>;
  backupUrls: string[];
  expiresAt?: number;
}

export interface ReaderMediaResource {
  kind: ReaderMediaKind;
  thumbnail?: string;
  variants: ReaderMediaVariant[];
  companionVideo?: ReaderMediaResource;
  subtitles?: ReaderSubtitle[];
  rejectedFormats?: Array<{
    formatId?: string;
    qualityLabel?: string;
    reason: string;
  }>;
}

export interface ReaderMediaSource {
  url: string;
  variant: ReaderMediaVariant;
  isExpired: boolean;
}

export interface ReaderVideoSource extends ReaderMediaSource {
  audio?: ReaderMediaSource;
  hasCustomHeaders: boolean;
  hasSplitAudio: boolean;
}

export interface ReaderLivePhotoData {
  stillUrl: string;
  stillBackupUrls: string[];
  videoSources: ReaderVideoSource[];
  aspectRatio: number;
  width?: number;
  height?: number;
  durationMs?: number;
}

export type ReaderEmbedProvider = "vimeo" | "youtube" | "bilibili";

export interface ReaderEmbedSource {
  provider: ReaderEmbedProvider;
  providerLabel: string;
  embedUrl: string;
  canonicalUrl: string;
}

export interface ReaderMediaIndex {
  officialPlayback?: boolean;
  playlist?: ReaderPlaylist;
  displayMarkdown(markdown: string): string;
  platformId?: string;
  articleKind?: string;
  canonicalUrl: string;
  coverUrl?: string;
  resources: ReaderMediaResource[];
  resourceFor(url: string): ReaderMediaResource | undefined;
  variantFor(url: string): ReaderMediaVariant | undefined;
  resolveVideoSources(
    media: ReaderMediaResource,
    now?: number,
  ): ReaderVideoSource[];
  resolveLivePhoto(
    media: ReaderMediaResource,
    now?: number,
  ): ReaderLivePhotoData | undefined;
  resolvePosterUrl(media: ReaderMediaResource): string | undefined;
  trailingMedia(inlineUrls: ReadonlySet<string>): ReaderMediaResource[];
}

const VALID_KINDS = new Set<ReaderMediaKind>([
  "image",
  "video",
  "audio",
  "animation",
  "livePhoto",
]);

const VALID_PROTOCOLS = new Set<ReaderMediaProtocol>(["http", "hls", "dash"]);

const SAFE_DATA_URI_RE =
  /^data:(?:image\/(?:svg\+xml|png|jpeg|jpg|webp|gif)|video\/(?:mp4|webm))(?:;charset=[^;,]+)?(?:;base64)?,/i;

const DIRECT_VIDEO_EXT_RE = /\.(?:mp4|webm|mov|m4v|m3u8)(?:$|\?)/i;
const HLS_EXT_RE = /\.m3u8(?:$|\?)/i;

const DEFAULT_VIDEO_ASPECT = 16 / 9;
const DEFAULT_LIVE_PHOTO_ASPECT = 4 / 3;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function asString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

function asPositiveInt(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  const rounded = Math.round(value);
  return rounded > 0 ? rounded : undefined;
}

function asTimestampMs(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return value > 1e12 ? value : value * 1000;
  }
  if (typeof value === "string" && value.trim()) {
    const parsed = Date.parse(value.trim());
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

export function normalizeMediaUrl(
  raw: unknown,
  baseUrl?: string,
): string | undefined {
  const input = asString(raw);
  if (!input) return undefined;
  if (SAFE_DATA_URI_RE.test(input)) return input;
  try {
    const parsed = baseUrl ? new URL(input, baseUrl) : new URL(input);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return undefined;
    }
    if (!parsed.hostname || parsed.username || parsed.password) {
      return undefined;
    }
    return parsed.toString();
  } catch {
    return undefined;
  }
}

export function isDirectVideoUrl(url: string): boolean {
  if (/^data:video\/(?:mp4|webm)/i.test(url)) return true;
  try {
    const parsed = new URL(url);
    return DIRECT_VIDEO_EXT_RE.test(parsed.pathname);
  } catch {
    return DIRECT_VIDEO_EXT_RE.test(url);
  }
}

function isHlsUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return HLS_EXT_RE.test(parsed.pathname);
  } catch {
    return HLS_EXT_RE.test(url);
  }
}

export function isHlsSource(source: ReaderMediaSource): boolean {
  return (
    source.variant.protocol === "hls" ||
    source.variant.mimeType?.toLowerCase() ===
      "application/vnd.apple.mpegurl" ||
    source.variant.mimeType?.toLowerCase() === "application/x-mpegurl" ||
    isHlsUrl(source.url)
  );
}

function isDirectVideoVariant(variant: ReaderMediaVariant): boolean {
  if (variant.mimeType?.toLowerCase().startsWith("video/")) return true;
  if (variant.protocol === "hls") return true;
  return isDirectVideoUrl(variant.url);
}

export function isReaderVideoAnimation(media: ReaderMediaResource): boolean {
  return (
    media.kind === "animation" && media.variants.some(isDirectVideoVariant)
  );
}

function normalizeHeaders(raw: unknown): Record<string, string> {
  if (!isRecord(raw)) return {};
  const headers: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw)) {
    const lower = key.toLowerCase();
    if (lower === "cookie" || lower === "authorization") continue;
    const stringVal = asString(value);
    if (stringVal) headers[key] = stringVal;
  }
  return headers;
}

function parseVariant(
  raw: unknown,
  baseUrl?: string,
  defaultHasVideo = true,
  defaultHasAudio = true,
): ReaderMediaVariant | undefined {
  if (!isRecord(raw)) return undefined;
  const url = normalizeMediaUrl(raw.url ?? raw.src, baseUrl);
  if (!url) return undefined;

  const rawProtocol = (asString(raw.protocol) ?? "http").toLowerCase();
  const protocol: ReaderMediaProtocol = VALID_PROTOCOLS.has(
    rawProtocol as ReaderMediaProtocol,
  )
    ? (rawProtocol as ReaderMediaProtocol)
    : isHlsUrl(url)
      ? "hls"
      : "http";

  const backupRaw = Array.isArray(raw.backupUrls)
    ? raw.backupUrls
    : Array.isArray(raw.backup_urls)
      ? raw.backup_urls
      : [];
  const backupUrls = backupRaw
    .map((item) => normalizeMediaUrl(item, baseUrl))
    .filter((item): item is string => Boolean(item && item !== url));

  const hasVideo =
    typeof raw.hasVideo === "boolean"
      ? raw.hasVideo
      : typeof raw.has_video === "boolean"
        ? raw.has_video
        : defaultHasVideo;
  const hasAudio =
    typeof raw.hasAudio === "boolean"
      ? raw.hasAudio
      : typeof raw.has_audio === "boolean"
        ? raw.has_audio
        : defaultHasAudio;

  return {
    url,
    protocol,
    mimeType: asString(raw.mimeType ?? raw.mime_type),
    width: asPositiveInt(raw.width),
    height: asPositiveInt(raw.height),
    durationMs: asPositiveInt(raw.durationMs ?? raw.duration_ms),
    bitrate: asPositiveInt(raw.bitrate),
    fps: asPositiveInt(Number(raw.fps ?? raw.frameRate ?? raw.frame_rate)),
    codecs: asString(raw.codecs),
    qualityLabel: asString(raw.qualityLabel),
    formatId:
      asString(raw.formatId ?? raw.itag) ??
      (typeof raw.itag === "number" ? String(raw.itag) : undefined),
    hasVideo,
    hasAudio,
    audioGroupId: asString(raw.audioGroupId ?? raw.audio_group_id),
    headers: normalizeHeaders(raw.headers),
    backupUrls,
    expiresAt: asTimestampMs(raw.expiresAt ?? raw.expires_at),
  };
}

function normalizeKind(raw: unknown): ReaderMediaKind | undefined {
  const value = asString(raw);
  if (!value) return undefined;
  if (value === "live_photo" || value.toLowerCase() === "livephoto") {
    return "livePhoto";
  }
  const lower = value.toLowerCase();
  if (VALID_KINDS.has(lower as ReaderMediaKind)) {
    return lower as ReaderMediaKind;
  }
  return undefined;
}

function parseResource(
  raw: unknown,
  baseUrl?: string,
): ReaderMediaResource | undefined {
  if (!isRecord(raw)) return undefined;
  const kind = normalizeKind(raw.kind ?? raw.type);
  if (!kind) return undefined;

  const defaultHasVideo = kind === "video";
  const defaultHasAudio = kind === "video" || kind === "audio";

  const variantsRaw = Array.isArray(raw.variants) ? raw.variants : [];
  const variants = variantsRaw
    .map((item) =>
      parseVariant(item, baseUrl, defaultHasVideo, defaultHasAudio),
    )
    .filter((item): item is ReaderMediaVariant => Boolean(item));

  // Fallback for simplified non-cliproot payloads that provide a top-level url.
  if (variants.length === 0) {
    const direct = parseVariant(raw, baseUrl, defaultHasVideo, defaultHasAudio);
    if (direct) variants.push(direct);
  }
  if (variants.length === 0) return undefined;

  const thumbnail = normalizeMediaUrl(
    raw.thumbnail ?? raw.poster ?? raw.cover,
    baseUrl,
  );

  let companionVideo = parseResource(
    raw.companionVideo ?? raw.companion_video,
    baseUrl,
  );
  if (!companionVideo && kind === "livePhoto") {
    const fallbackVideoUrl = normalizeMediaUrl(
      raw.videoUrl ?? raw.video_url ?? raw.liveVideoUrl ?? raw.live_video_url,
      baseUrl,
    );
    if (fallbackVideoUrl) {
      companionVideo = {
        kind: "video",
        thumbnail: thumbnail ?? variants[0]?.url,
        variants: [
          {
            url: fallbackVideoUrl,
            protocol: isHlsUrl(fallbackVideoUrl) ? "hls" : "http",
            hasVideo: true,
            hasAudio: true,
            headers: {},
            backupUrls: [],
          },
        ],
      };
    }
  }

  return {
    kind,
    thumbnail,
    variants,
    companionVideo,
  };
}

function allVariants(resources: readonly ReaderMediaResource[]) {
  const list: ReaderMediaVariant[] = [];
  for (const media of resources) {
    list.push(...media.variants);
    if (media.companionVideo) {
      list.push(...media.companionVideo.variants);
    }
  }
  return list;
}

function orderedUrls(variant: ReaderMediaVariant): string[] {
  const raw = [variant.url, ...variant.backupUrls];
  const https: string[] = [];
  const other: string[] = [];
  const seen = new Set<string>();
  for (const url of raw) {
    if (seen.has(url)) continue;
    seen.add(url);
    if (url.startsWith("https://")) https.push(url);
    else other.push(url);
  }
  return [...https, ...other];
}

function videoPreference(
  variant: ReaderMediaVariant,
  linkedAudio: boolean,
): number {
  const audioScore = variant.hasAudio || linkedAudio ? 0 : 3;
  const codec = variant.codecs?.toLowerCase();
  const isMp4 =
    variant.mimeType?.toLowerCase().startsWith("video/mp4") ||
    /\.mp4(?:$|\?)/i.test(variant.url);
  if (isMp4 && (!codec || codec.includes("avc") || codec.includes("h264"))) {
    return audioScore;
  }
  return audioScore + (variant.protocol === "hls" ? 1 : 2);
}

function audioPreference(variant: ReaderMediaVariant): number {
  const codec = variant.codecs?.toLowerCase();
  if (
    codec?.includes("mp4a") ||
    codec?.includes("aac") ||
    (!codec && variant.mimeType?.toLowerCase() === "audio/mp4")
  ) {
    return 0;
  }
  if (
    codec?.includes("opus") ||
    variant.mimeType?.toLowerCase() === "audio/mpeg"
  ) {
    return 1;
  }
  return 2;
}

export function audioBelongsToVideo(
  media: ReaderMediaResource,
  resources: readonly ReaderMediaResource[],
): boolean {
  if (media.kind !== "audio") return false;
  const videoGroups = new Set<string>();
  for (const variant of allVariants(resources)) {
    if (variant.hasVideo && !variant.hasAudio && variant.audioGroupId) {
      videoGroups.add(variant.audioGroupId);
    }
  }
  if (videoGroups.size === 0) return false;
  return media.variants.every(
    (variant) =>
      variant.hasAudio &&
      !variant.hasVideo &&
      Boolean(variant.audioGroupId && videoGroups.has(variant.audioGroupId)),
  );
}

export function resolveVideoSourcesForResources(
  media: ReaderMediaResource,
  resources: readonly ReaderMediaResource[],
  now = Date.now(),
): ReaderVideoSource[] {
  const animation = isReaderVideoAnimation(media);
  const candidates = media.variants.filter(
    (variant) =>
      variant.hasVideo || (animation && isDirectVideoVariant(variant)),
  );
  const audioGroups = new Map<string, ReaderMediaVariant[]>();
  for (const variant of allVariants(resources)) {
    if (variant.audioGroupId && variant.hasAudio && !variant.hasVideo) {
      const group = audioGroups.get(variant.audioGroupId) ?? [];
      group.push(variant);
      audioGroups.set(variant.audioGroupId, group);
    }
  }
  for (const group of audioGroups.values()) {
    group.sort((a, b) => {
      const codecCmp = audioPreference(a) - audioPreference(b);
      if (codecCmp !== 0) return codecCmp;
      return (b.bitrate ?? 0) - (a.bitrate ?? 0);
    });
  }

  const sources: ReaderVideoSource[] = [];
  const seen = new Set<string>();

  for (let pref = 0; pref < 6; pref += 1) {
    for (const variant of candidates) {
      const linkedAudio =
        !variant.hasAudio && variant.audioGroupId
          ? (audioGroups.get(variant.audioGroupId) ?? [])
          : [];
      if (videoPreference(variant, linkedAudio.length > 0) !== pref) continue;

      const variantExpired = Boolean(
        variant.expiresAt != null && variant.expiresAt <= now,
      );
      const hasCustomHeaders = Object.keys(variant.headers).length > 0;

      for (const url of orderedUrls(variant)) {
        if (linkedAudio.length === 0) {
          const key = `${url}\0`;
          if (seen.has(key)) continue;
          seen.add(key);
          sources.push({
            url,
            variant,
            isExpired: variantExpired,
            hasCustomHeaders,
            hasSplitAudio: false,
          });
          continue;
        }

        for (const audioTrack of linkedAudio) {
          const audioExpired = Boolean(
            audioTrack.expiresAt != null && audioTrack.expiresAt <= now,
          );
          for (const audioUrl of orderedUrls(audioTrack)) {
            const key = `${url}\0${audioUrl}`;
            if (seen.has(key)) continue;
            seen.add(key);
            sources.push({
              url,
              variant,
              audio: {
                url: audioUrl,
                variant: audioTrack,
                isExpired: audioExpired,
              },
              isExpired: variantExpired || audioExpired,
              hasCustomHeaders:
                hasCustomHeaders || Object.keys(audioTrack.headers).length > 0,
              hasSplitAudio: true,
            });
          }
        }
      }
    }
  }

  return sources;
}

export function resolveAspectRatio(
  media: ReaderMediaResource,
  fallback = DEFAULT_VIDEO_ASPECT,
): number {
  const primary = media.variants[0];
  if (primary?.width && primary.height) {
    return clampAspectRatio(primary.width / primary.height);
  }
  const companion = media.companionVideo?.variants[0];
  if (companion?.width && companion.height) {
    return clampAspectRatio(companion.width / companion.height);
  }
  return fallback;
}

function clampAspectRatio(ratio: number): number {
  if (!Number.isFinite(ratio) || ratio <= 0) return DEFAULT_VIDEO_ASPECT;
  return Math.min(2.6, Math.max(0.45, ratio));
}

export function formatDurationMs(durationMs?: number): string | undefined {
  if (!durationMs || !Number.isFinite(durationMs) || durationMs <= 0) {
    return undefined;
  }
  const totalSeconds = Math.max(1, Math.round(durationMs / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

export function resolvePlatformEmbed(
  rawUrl?: string,
  platformId?: string,
): ReaderEmbedSource | undefined {
  const urlString = normalizeMediaUrl(rawUrl);
  if (!urlString || urlString.startsWith("data:")) return undefined;

  let parsed: URL;
  try {
    parsed = new URL(urlString);
  } catch {
    return undefined;
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
  const normalizedPlatform = platformId?.toLowerCase();
  const official = officialVideoEmbed(urlString, normalizedPlatform);
  if (official)
    return {
      provider: official.platform,
      providerLabel: official.platform === "youtube" ? "YouTube" : "Bilibili",
      embedUrl: official.embedUrl,
      canonicalUrl: official.sourceUrl,
    };

  // Vimeo
  if (
    host === "vimeo.com" ||
    host === "player.vimeo.com" ||
    normalizedPlatform === "vimeo"
  ) {
    const vimeoMatch = parsed.pathname.match(
      /\/(?:video\/)?(\d{4,15})(?:\/|$)/,
    );
    if (vimeoMatch?.[1]) {
      return {
        provider: "vimeo",
        providerLabel: "Vimeo",
        embedUrl: `https://player.vimeo.com/video/${vimeoMatch[1]}?dnt=1`,
        canonicalUrl: urlString,
      };
    }
  }

  return undefined;
}

export function createDirectVideoResource(
  url: string,
  poster?: string,
): ReaderMediaResource {
  return {
    kind: "video",
    thumbnail: poster,
    variants: [
      {
        url,
        protocol: isHlsUrl(url) ? "hls" : "http",
        hasVideo: true,
        hasAudio: true,
        headers: {},
        backupUrls: [],
      },
    ],
  };
}

function resourceHasInlineUrl(
  media: ReaderMediaResource,
  inlineUrls: ReadonlySet<string>,
): boolean {
  const candidates = [
    media,
    ...(media.companionVideo ? [media.companionVideo] : []),
  ];
  for (const resource of candidates) {
    for (const variant of resource.variants) {
      if (inlineUrls.has(variant.url)) return true;
      for (const backup of variant.backupUrls) {
        if (inlineUrls.has(backup)) return true;
      }
    }
  }
  return false;
}

function publicResources(
  rows: unknown[],
  baseUrl: string,
  singlePlatformVideo: boolean,
) {
  const resources: ReaderMediaResource[] = [];
  const groupedVideos = new Map<string, ReaderMediaResource>();
  let platformVideo: ReaderMediaResource | undefined;

  for (const row of rows) {
    if (!isRecord(row)) continue;
    const kind = normalizeKind(row.kind);
    if (!kind) continue;
    const variant = parseVariant(
      {
        ...row,
        durationMs:
          typeof row.duration === "number" ? row.duration * 1000 : undefined,
        codecs: [row.videoCodec, row.audioCodec]
          .map(asString)
          .filter(Boolean)
          .join(", "),
        protocol:
          row.formatId === "HLS"
            ? "hls"
            : row.formatId === "DASH"
              ? "dash"
              : row.protocol,
      },
      baseUrl,
      kind === "livePhoto" ||
        (kind === "video" && row.streamType !== "audioOnly"),
      kind === "audio" ||
        ((kind === "video" || kind === "livePhoto") &&
          row.streamType !== "videoOnly"),
    );
    if (!variant) continue;
    const thumbnail = normalizeMediaUrl(row.thumbnailUrl, baseUrl);
    if (kind === "livePhoto") {
      const still = parseResource({ kind, url: thumbnail }, baseUrl);
      if (still) {
        still.companionVideo = { kind: "video", variants: [variant] };
        resources.push(still);
      }
      continue;
    }
    const resource = { kind, variants: [variant], thumbnail };
    const group = asString(row.resourceId);
    if (!singlePlatformVideo && kind === "video" && group) {
      const existing = groupedVideos.get(group);
      if (existing) {
        existing.variants.push(variant);
        existing.thumbnail ??= thumbnail;
      } else {
        groupedVideos.set(group, resource);
        resources.push(resource);
      }
      continue;
    }
    if (
      singlePlatformVideo &&
      (kind === "video" || (kind === "audio" && row.streamType === "audioOnly"))
    ) {
      if (!platformVideo) {
        platformVideo = { kind: "video", variants: [], thumbnail };
        resources.push(platformVideo);
      }
      platformVideo.thumbnail ??= thumbnail;
      platformVideo.variants.push(variant);
      continue;
    }
    resources.push(resource);
  }
  const splitAudio = platformVideo?.variants.filter(
    (variant) => !variant.hasVideo && variant.hasAudio,
  );
  if (platformVideo && splitAudio?.length) {
    const defaultGroup = splitAudio[0]!.audioGroupId ?? "public-video";
    for (const variant of platformVideo.variants) {
      if (!variant.hasAudio || !variant.hasVideo)
        variant.audioGroupId ??= defaultGroup;
    }
  }
  return resources;
}

export function createReaderMediaIndex(
  metadata: Record<string, unknown> | undefined,
  canonicalUrl: string,
  savedCoverUrl?: string | null,
): ReaderMediaIndex {
  const envelope = isRecord(metadata) ? metadata : {};
  const publicResult =
    isRecord(envelope.parseResult) && !Array.isArray(envelope.media)
      ? envelope.parseResult
      : typeof envelope.platform === "string" &&
          typeof envelope.type === "string" &&
          !envelope.platformId
        ? envelope
        : undefined;
  const meta = publicResult ?? envelope;
  const baseUrl =
    normalizeMediaUrl(
      meta.canonicalUrl ?? meta.resolvedUrl ?? meta.sourceUrl,
      canonicalUrl,
    ) ?? canonicalUrl;
  const platformId = asString(
    meta.platformId ?? meta.platform_id ?? meta.platform,
  );
  const articleKind = asString(meta.kind ?? meta.type);
  const singlePlatformVideo =
    articleKind === "video" &&
    (platformId === "youtube" || platformId === "bilibili");
  const officialPlayback =
    singlePlatformVideo || Boolean(officialVideoEmbed(baseUrl, platformId));
  const coverUrl =
    normalizeMediaUrl(savedCoverUrl, baseUrl) ??
    normalizeMediaUrl(
      meta.cover ?? meta.coverImage ?? meta.cover_image,
      baseUrl,
    );

  const rawMedia = Array.isArray(meta.media) ? meta.media : [];
  const resources = publicResult
    ? publicResources(rawMedia, baseUrl, singlePlatformVideo)
    : rawMedia
        .map((item) => parseResource(item, baseUrl))
        .filter((item): item is ReaderMediaResource => Boolean(item));
  const playlist = readReaderPlaylist(meta.playlist);

  const videos = resources.filter((resource) => resource.kind === "video");
  if (
    singlePlatformVideo &&
    videos.length === 1 &&
    Array.isArray(meta.formatsWithoutUrl)
  ) {
    videos[0]!.rejectedFormats = meta.formatsWithoutUrl.flatMap((raw) => {
      if (!isRecord(raw) || !asString(raw.unavailableReason)) return [];
      return [
        {
          formatId: asString(raw.formatId),
          qualityLabel: asString(raw.qualityLabel),
          reason: asString(raw.unavailableReason)!,
        },
      ];
    });
  }
  const extra =
    platformId && isRecord(meta.extra) ? meta.extra[platformId] : undefined;
  const result = envelope.subtitleResult;
  const matching =
    isRecord(result) &&
    result.platform === platformId &&
    normalizeMediaUrl(result.sourceUrl) === baseUrl;
  const subtitles =
    platformId === "youtube" || platformId === "bilibili"
      ? readReaderSubtitles(extra, matching ? result : undefined, platformId)
      : [];
  if (singlePlatformVideo && videos.length === 1 && subtitles.length) {
    videos[0]!.subtitles = subtitles;
  }

  const resourceByUrl = new Map<string, ReaderMediaResource>();
  const variantByUrl = new Map<string, ReaderMediaVariant>();

  for (const media of resources) {
    // Preserve primary resource mapping (e.g. livePhoto maps both still and companion URLs to the livePhoto resource).
    for (const sub of [
      media,
      ...(media.companionVideo ? [media.companionVideo] : []),
    ]) {
      for (const variant of sub.variants) {
        for (const url of [variant.url, ...variant.backupUrls]) {
          if (!resourceByUrl.has(url)) {
            resourceByUrl.set(url, media);
          }
          if (!variantByUrl.has(url)) {
            variantByUrl.set(url, variant);
          }
        }
      }
    }
  }

  return {
    officialPlayback,
    platformId,
    playlist: playlist?.platform === platformId ? playlist : undefined,
    articleKind,
    canonicalUrl: baseUrl,
    coverUrl,
    resources,
    displayMarkdown(markdown: string) {
      return officialPlayback
        ? markdown
        : withoutSavedTranscript(markdown, subtitles);
    },
    resourceFor(url: string) {
      const normalized = normalizeMediaUrl(url, baseUrl) ?? url;
      return resourceByUrl.get(normalized) ?? resourceByUrl.get(url);
    },
    variantFor(url: string) {
      const normalized = normalizeMediaUrl(url, baseUrl) ?? url;
      return variantByUrl.get(normalized) ?? variantByUrl.get(url);
    },
    resolveVideoSources(media: ReaderMediaResource, now?: number) {
      return officialPlayback
        ? []
        : resolveVideoSourcesForResources(media, resources, now);
    },
    resolveLivePhoto(
      media: ReaderMediaResource,
      now?: number,
    ): ReaderLivePhotoData | undefined {
      if (media.kind !== "livePhoto") return undefined;
      const primaryVariant = media.variants[0];
      const urls = primaryVariant ? orderedUrls(primaryVariant) : [];
      const stillUrl = urls[0] ?? media.thumbnail;
      if (!stillUrl) return undefined;
      const stillBackupUrls = urls.slice(1);
      const videoSources = media.companionVideo
        ? resolveVideoSourcesForResources(media.companionVideo, resources, now)
        : [];
      const aspectRatio = resolveAspectRatio(media, DEFAULT_LIVE_PHOTO_ASPECT);
      return {
        stillUrl,
        stillBackupUrls,
        videoSources,
        aspectRatio,
        width: primaryVariant?.width,
        height: primaryVariant?.height,
        durationMs: media.companionVideo?.variants[0]?.durationMs,
      };
    },
    resolvePosterUrl(media: ReaderMediaResource): string | undefined {
      if (media.thumbnail) return media.thumbnail;
      if (media.kind === "livePhoto" && media.variants[0]) {
        return orderedUrls(media.variants[0])[0];
      }
      return coverUrl;
    },
    trailingMedia(inlineUrls: ReadonlySet<string>): ReaderMediaResource[] {
      return resources.filter((media) => {
        if (audioBelongsToVideo(media, resources)) return false;
        return !resourceHasInlineUrl(media, inlineUrls);
      });
    },
  };
}
