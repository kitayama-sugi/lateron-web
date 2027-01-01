import * as m from "../../../paraglide/messages.js";
import type { TimelineTrackKind } from "./timeline-types";

export function timelineTrackLabel(kind: TimelineTrackKind) {
  return ({ frames: m.tl_frames, subtitles: m.tl_subtitles, words: m.tl_words, notes: m.tl_notes, ai: m.tl_ai })[kind]();
}
export function timelineEmptyLabel(kind: TimelineTrackKind) {
  return ({ frames: m.tl_empty_frames, subtitles: m.tl_empty_subtitles, words: m.tl_empty_words, notes: m.tl_empty_notes, ai: m.tl_empty_ai })[kind]();
}
