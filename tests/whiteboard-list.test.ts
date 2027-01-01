import { expect, test } from "bun:test";
import {
  listItems,
  removeEmptyListItem,
  replaceListSelection,
} from "../src/features/library/whiteboard/list";

test("list rows preserve empty items, spaces and literal plain text", () => {
  expect(listItems("")).toEqual([""]);
  expect(listItems("first\n\n  \n")).toEqual(["first", "", "  ", ""]);
  expect(listItems("first\r\nsecond\rthird\n")).toEqual([
    "first",
    "second",
    "third",
    "",
  ]);
  expect(listItems("- literal\n• literal\n<b>plain text</b>")).toEqual([
    "- literal",
    "• literal",
    "<b>plain text</b>",
  ]);
});

test("Enter splits at the caret or replaces the selected range without mutating rows", () => {
  const items = ["before", "alpha beta", "after"];
  expect(replaceListSelection(items, 1, 5, 5, "\n")).toEqual({
    items: ["before", "alpha", " beta", "after"],
    focus: { index: 2, offset: 0 },
  });
  expect(replaceListSelection(items, 1, 5, 6, "\n")).toEqual({
    items: ["before", "alpha", "beta", "after"],
    focus: { index: 2, offset: 0 },
  });
  expect(replaceListSelection(items, 1, 0, 0, "\n")).toEqual({
    items: ["before", "", "alpha beta", "after"],
    focus: { index: 2, offset: 0 },
  });
  expect(replaceListSelection(items, 1, 10, 10, "\n")).toEqual({
    items: ["before", "alpha beta", "", "after"],
    focus: { index: 2, offset: 0 },
  });
  expect(items).toEqual(["before", "alpha beta", "after"]);
});

test("new and consecutive trailing empty rows survive serialization", () => {
  const first = replaceListSelection(["point"], 0, 5, 5, "\n");
  const second = replaceListSelection(first.items, 1, 0, 0, "\n");
  expect(first.items).toEqual(["point", ""]);
  expect(second.items).toEqual(["point", "", ""]);
  expect(listItems(second.items.join("\n"))).toEqual(second.items);
  expect(replaceListSelection([""], 0, 0, 0, "\n")).toEqual({
    items: ["", ""],
    focus: { index: 1, offset: 0 },
  });
});

test("multiline paste preserves surrounding text, blank lines and literal markup", () => {
  const items = ["untouched", "left SELECT right", "last"];
  const edit = replaceListSelection(
    items,
    1,
    5,
    11,
    "one\r\n\r\n<b>two</b>\rthree",
  );
  expect(edit).toEqual({
    items: ["untouched", "left one", "", "<b>two</b>", "three right", "last"],
    focus: { index: 4, offset: 5 },
  });
  expect(items).toEqual(["untouched", "left SELECT right", "last"]);
  expect(replaceListSelection(["prefixsuffix"], 0, 6, 6, "a\nb\n")).toEqual({
    items: ["prefixa", "b", "suffix"],
    focus: { index: 2, offset: 0 },
  });
  expect(replaceListSelection(["replace"], 0, 0, 7, "a\n\n")).toEqual({
    items: ["a", "", ""],
    focus: { index: 2, offset: 0 },
  });
});

test("plain replacements keep the caret before the existing suffix", () => {
  expect(replaceListSelection(["left right"], 0, 5, 5, "new ")).toEqual({
    items: ["left new right"],
    focus: { index: 0, offset: 9 },
  });
  // DOM selection offsets, like string slices, count UTF-16 code units.
  expect(replaceListSelection(["🧠 recall"], 0, 2, 3, "\n记忆")).toEqual({
    items: ["🧠", "记忆recall"],
    focus: { index: 1, offset: 2 },
  });
});

test("empty Backspace focuses the previous row's end without removing other blanks", () => {
  const items = ["previous", "", "", "next"];
  expect(removeEmptyListItem(items, 1)).toEqual({
    items: ["previous", "", "next"],
    focus: { index: 0, offset: 8 },
  });
  expect(removeEmptyListItem(items, 2)).toEqual({
    items: ["previous", "", "next"],
    focus: { index: 1, offset: 0 },
  });
  expect(removeEmptyListItem(["previous", ""], 1)).toEqual({
    items: ["previous"],
    focus: { index: 0, offset: 8 },
  });
  expect(items).toEqual(["previous", "", "", "next"]);
});

test("empty Backspace handles the first and only rows without discarding text", () => {
  expect(removeEmptyListItem(["", "next"], 0)).toEqual({
    items: ["next"],
    focus: { index: 0, offset: 0 },
  });
  expect(removeEmptyListItem([""], 0)).toBeNull();
  expect(removeEmptyListItem(["text", ""], 0)).toBeNull();
  expect(removeEmptyListItem([" ", ""], 0)).toBeNull();
});
