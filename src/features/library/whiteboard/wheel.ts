import type { WheelEvent as ReactWheelEvent } from "react";

type WheelAxes = Pick<WheelEvent, "deltaX" | "deltaY" | "shiftKey">;
type ScrollBox = Pick<
  Element,
  "scrollWidth" | "scrollHeight" | "clientWidth" | "clientHeight"
>;
type Overflow = Pick<CSSStyleDeclaration, "overflowX" | "overflowY">;
const scrollable = new Set(["auto", "scroll", "overlay"]);

export function isCanvasZoomGesture(
  event: Pick<WheelEvent, "ctrlKey" | "metaKey">,
) {
  // Trackpad pinching is delivered as a Ctrl-modified wheel event by browsers.
  return event.ctrlKey || event.metaKey;
}

export function hasWheelScrollArea(
  box: ScrollBox,
  style: Overflow,
  wheel: WheelAxes,
) {
  const horizontal =
    wheel.deltaX !== 0 || (wheel.shiftKey && wheel.deltaY !== 0);
  const vertical = !wheel.shiftKey && wheel.deltaY !== 0;
  // Use total capacity, not remaining distance: reaching the edge must not zoom.
  return (
    (vertical &&
      scrollable.has(style.overflowY) &&
      box.scrollHeight > box.clientHeight + 1) ||
    (horizontal &&
      scrollable.has(style.overflowX) &&
      box.scrollWidth > box.clientWidth + 1)
  );
}

/** Gate before React Flow's native wheel listener, preserving native scrolling. */
export function captureCardWheel(event: ReactWheelEvent<HTMLDivElement>) {
  if (isCanvasZoomGesture(event)) return;
  const boundary = event.currentTarget;
  const target = event.target instanceof Element ? event.target : null;
  if (!target || !boundary.contains(target)) return;

  const editor = target.closest("input,textarea,select,[contenteditable]");
  const active = boundary.ownerDocument.activeElement;
  if (
    editor &&
    boundary.contains(editor) &&
    (editor.matches("input,textarea,select") ||
      (editor as HTMLElement).isContentEditable) &&
    active &&
    (editor === active || editor.contains(active))
  ) {
    event.stopPropagation();
    return;
  }

  const view = boundary.ownerDocument.defaultView;
  for (
    let element: Element | null = target;
    element;
    element = element.parentElement
  ) {
    // Avoid style reads for the usual short text/image card with no overflow.
    if (
      view &&
      (element.scrollHeight > element.clientHeight + 1 ||
        element.scrollWidth > element.clientWidth + 1) &&
      hasWheelScrollArea(element, view.getComputedStyle(element), event)
    ) {
      // Deliberately do not preventDefault: the browser should scroll the content.
      event.stopPropagation();
      return;
    }
    if (element === boundary) break;
  }
}
