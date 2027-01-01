import { expect, test } from "bun:test";
import {
  hasWheelScrollArea,
  isCanvasZoomGesture,
} from "../src/features/library/whiteboard/wheel";

const box = {
  clientWidth: 200,
  scrollWidth: 200,
  clientHeight: 100,
  scrollHeight: 100,
};
const style = { overflowX: "auto", overflowY: "auto" };
const wheel = { deltaX: 0, deltaY: 120, shiftKey: false };

test("short content and one-pixel rounding do not create wheel dead zones", () => {
  expect(hasWheelScrollArea(box, style, wheel)).toBe(false);
  expect(hasWheelScrollArea({ ...box, scrollHeight: 101 }, style, wheel)).toBe(
    false,
  );
  expect(hasWheelScrollArea({ ...box, scrollHeight: 102 }, style, wheel)).toBe(
    true,
  );
});

test("only actual scroll containers consume ordinary wheel events", () => {
  for (const overflowY of ["auto", "scroll", "overlay"])
    expect(
      hasWheelScrollArea(
        { ...box, scrollHeight: 400 },
        { ...style, overflowY },
        wheel,
      ),
    ).toBe(true);
  for (const overflowY of ["hidden", "clip", "visible"])
    expect(
      hasWheelScrollArea(
        { ...box, scrollHeight: 400 },
        { ...style, overflowY },
        wheel,
      ),
    ).toBe(false);
});

test("scroll boundaries do not switch ordinary wheel input into canvas zoom", () => {
  const top = { ...box, scrollHeight: 400, scrollTop: 0 };
  const bottom = { ...top, scrollTop: 300 };
  expect(hasWheelScrollArea(top, style, { ...wheel, deltaY: -120 })).toBe(true);
  expect(hasWheelScrollArea(bottom, style, wheel)).toBe(true);
});

test("horizontal and Shift-wheel scrolling follow the intended axis", () => {
  const wide = { ...box, scrollWidth: 500 };
  expect(hasWheelScrollArea(wide, style, wheel)).toBe(false);
  expect(hasWheelScrollArea(wide, style, { ...wheel, shiftKey: true })).toBe(
    true,
  );
  expect(
    hasWheelScrollArea(wide, style, { ...wheel, deltaX: 120, deltaY: 0 }),
  ).toBe(true);
  expect(
    hasWheelScrollArea({ ...box, scrollHeight: 400 }, style, {
      ...wheel,
      shiftKey: true,
    }),
  ).toBe(false);
});

test("Ctrl/pinch and Command are explicit canvas zoom gestures", () => {
  expect(isCanvasZoomGesture({ ctrlKey: false, metaKey: false })).toBe(false);
  expect(isCanvasZoomGesture({ ctrlKey: true, metaKey: false })).toBe(true);
  expect(isCanvasZoomGesture({ ctrlKey: false, metaKey: true })).toBe(true);
});
