import type { TextBlockAnchor } from "../types";
import type { CaretRange } from "../selection";

export type SelectionSource = "gesture" | "mark";

export interface CustomSelectionPayload {
  quote: string;
  anchors: TextBlockAnchor[];
  source: SelectionSource;
}

export type ApplyCaretRange = (
  nextRange: CaretRange | null,
  options?: { keepPreviousOnEmpty?: boolean; source?: SelectionSource },
) => boolean;
