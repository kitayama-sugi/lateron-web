export interface ListFocus {
  index: number;
  offset: number;
}

export interface ListEdit {
  items: string[];
  focus: ListFocus;
}

/** Empty (including trailing) rows are part of the document, not placeholders. */
export function listItems(text: string): string[] {
  return text.split(/\r\n?|\n/);
}

/** Replace a selection with plain text, putting each pasted line in its own row. */
export function replaceListSelection(
  items: readonly string[],
  index: number,
  start: number,
  end: number,
  text: string,
): ListEdit {
  const lines = listItems(text);
  const prefix = items[index].slice(0, start);
  const suffix = items[index].slice(end);
  const offset =
    (lines.length === 1 ? prefix.length : 0) + lines[lines.length - 1].length;
  lines[0] = prefix + lines[0];
  lines[lines.length - 1] += suffix;
  return {
    items: [...items.slice(0, index), ...lines, ...items.slice(index + 1)],
    focus: { index: index + lines.length - 1, offset },
  };
}

/** Keep at least one editable row; removing the first row focuses its successor. */
export function removeEmptyListItem(
  items: readonly string[],
  index: number,
): ListEdit | null {
  if (items[index] !== "" || items.length === 1) return null;
  const next = [...items.slice(0, index), ...items.slice(index + 1)];
  const previous = Math.max(0, index - 1);
  return {
    items: next,
    focus: { index: previous, offset: index > 0 ? next[previous].length : 0 },
  };
}
