import type { ReaderMediaVariant, ReaderVideoSource } from "./media";

export function qualityLabel(variant: ReaderMediaVariant): string | undefined {
  const label = variant.qualityLabel?.match(/(\d{2,5})\s*p(?:\s*(\d+(?:\.\d+)?))?/i);
  const height = label?.[1] ?? variant.height;
  if (!height) return undefined;
  const fps = label?.[2] ? Math.round(Number(label[2])) : variant.fps;
  return `${height}p${fps ?? ""}`;
}

export function sameQuality(a: ReaderMediaVariant, b: ReaderMediaVariant) {
  if (a === b) return true;
  const label = qualityLabel(a);
  return label !== undefined && label === qualityLabel(b);
}

// Keep the existing starting quality and source preference when support is tied.
export function orderByPlaybackSupport(
  sources: ReaderVideoSource[],
  canPlay: (type: string) => CanPlayTypeResult,
): ReaderVideoSource[] {
  const scores = new Map<ReaderMediaVariant, number>();
  function support(variant: ReaderMediaVariant) {
    const cached = scores.get(variant);
    if (cached !== undefined) return cached;
    if (variant.protocol !== "http") return 1;
    const mime = variant.mimeType;
    if (!mime) return 1;
    const type = variant.codecs && !/;\s*codecs=/i.test(mime)
      ? `${mime}; codecs="${variant.codecs}"` : mime;
    const answer = canPlay(type);
    const score = answer === "probably" ? 2 : answer === "maybe" ? 1 : 0;
    scores.set(variant, score);
    return score;
  }

  const groups = new Map<string | ReaderMediaVariant, ReaderVideoSource[]>();
  for (const source of sources) {
    const key = qualityLabel(source.variant) ?? source.variant;
    const group = groups.get(key);
    if (group) group.push(source);
    else groups.set(key, [source]);
  }
  function score(source: ReaderVideoSource) {
    return Math.min(support(source.variant), source.audio ? support(source.audio.variant) : 2);
  }
  return Array.from(groups.values()).flatMap(group => group.sort((a, b) => score(b) - score(a)));
}
