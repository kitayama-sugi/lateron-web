import type { ReaderMediaVariant, ReaderVideoSource } from "./media";

import { sameQuality } from "./videoQuality";

const MAX_ATTEMPTS = 3;
const key = (source: ReaderVideoSource) => `${source.url}\0${source.audio?.url ?? ""}`;

// One user-selected format, bounded backup attempts, then the last working source.
// A failed video URL is not retried with every possible audio-track combination.
export class ReaderVideoFallback {
  private current = 0;
  private selected?: ReaderMediaVariant;
  private lastGood?: number;
  private attempted = new Set<string>();
  private failures = new Set<string>();
  private badVideo = new Set<string>();
  private badAudio = new Set<string>();

  reset() {
    this.current = 0;
    this.selected = undefined;
    this.lastGood = undefined;
    this.attempted.clear();
    this.failures.clear();
    this.badVideo.clear();
    this.badAudio.clear();
  }

  private usable(source: ReaderVideoSource) {
    return !source.isExpired && !this.badVideo.has(source.url) &&
      (!source.audio || !this.badAudio.has(source.audio.url));
  }

  select(sources: readonly ReaderVideoSource[], index: number): number | null {
    const variant = sources[index]?.variant;
    if (!variant) return null;
    const next = sources.findIndex(source => sameQuality(source.variant, variant) && this.usable(source));
    if (next < 0) return null;
    this.selected = variant;
    this.current = next;
    this.attempted = new Set([key(sources[next]!)]);
    this.failures.clear();
    return next;
  }

  ready(index: number) {
    if (index === this.current) this.lastGood = index;
  }

  fail(sources: readonly ReaderVideoSource[], index: number, kind: "video" | "audio") {
    const source = sources[index];
    if (!source || index !== this.current || this.failures.has(key(source))) return undefined;
    this.failures.add(key(source));
    this.attempted.add(key(source));
    if (kind === "audio" && source.audio) this.badAudio.add(source.audio.url);
    else this.badVideo.add(source.url);
    const variant = this.selected ?? source.variant;
    const next = this.attempted.size < MAX_ATTEMPTS ? sources.findIndex(candidate =>
      sameQuality(candidate.variant, variant) && this.usable(candidate) && !this.attempted.has(key(candidate)),
    ) : -1;
    if (next >= 0) {
      this.current = next;
      this.attempted.add(key(sources[next]!));
      return { next, restored: false };
    }
    const previous = this.lastGood === undefined ? undefined : sources[this.lastGood];
    if (previous && this.lastGood !== index && this.usable(previous)) {
      this.current = this.lastGood!;
      this.selected = previous.variant;
      this.attempted = new Set([key(previous)]);
      return { next: this.current, restored: true };
    }
    return { next: null, restored: false };
  }
}
