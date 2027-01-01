import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type KeyboardEvent,
} from "react";
import * as m from "../../../paraglide/messages.js";
import {
  listItems,
  removeEmptyListItem,
  replaceListSelection,
  type ListFocus,
} from "./list";
import "./board-list.css";

interface BoardListProps {
  text: string;
  onChange: (text: string) => void;
}

export function BoardList({ text, onChange }: BoardListProps) {
  // Canvas node data is reconciled in a parent layout effect. Keep native input
  // current immediately instead of briefly restoring its previous prop value.
  const [draft, setDraft] = useState(text);
  const items = useMemo(() => listItems(draft), [draft]);
  const inputs = useRef<(HTMLTextAreaElement | null)[]>([]);
  const composing = useRef(false);
  const pendingFocus = useRef<{
    text: string;
    target: ListFocus;
    origin: Element | null;
  } | null>(null);
  useLayoutEffect(() => setDraft(text), [text]);

  // Only structural user edits request focus, never typing or document refreshes.
  useLayoutEffect(() => {
    const request = pendingFocus.current;
    pendingFocus.current = null;
    if (
      !request ||
      request.text !== draft ||
      (document.activeElement !== request.origin &&
        (request.origin?.isConnected ||
          document.activeElement !== document.body))
    )
      return;
    const input = inputs.current[request.target.index];
    if (!input) return;
    input.focus({ preventScroll: true });
    input.setSelectionRange(request.target.offset, request.target.offset);

    // Scroll just the card's body, not the transformed whiteboard viewport.
    const body = input.closest<HTMLElement>(".wb-card-body");
    if (!body || body.scrollHeight <= body.clientHeight) return;
    const bounds = body.getBoundingClientRect();
    const row = input.getBoundingClientRect();
    const scale = bounds.height / body.offsetHeight;
    if (!scale) return;
    if (row.top < bounds.top) body.scrollTop += (row.top - bounds.top) / scale;
    else if (row.bottom > bounds.bottom)
      body.scrollTop +=
        (Math.min(row.bottom, row.top + bounds.height) - bounds.bottom) / scale;
  }, [draft]);

  function save(next: string[], focus?: ListFocus) {
    const value = next.join("\n");
    pendingFocus.current = focus
      ? { text: value, target: focus, origin: document.activeElement }
      : null;
    setDraft(value);
    onChange(value);
  }

  function changeItem(index: number, event: ChangeEvent<HTMLTextAreaElement>) {
    const input = event.currentTarget;
    const lines = listItems(input.value);
    const next = [
      ...items.slice(0, index),
      ...lines,
      ...items.slice(index + 1),
    ];
    // Native input (e.g. Shift+Enter or dictation) can also introduce newlines.
    if (
      lines.length > 1 &&
      !composing.current &&
      !(event.nativeEvent as InputEvent).isComposing
    ) {
      const before = listItems(input.value.slice(0, input.selectionStart));
      save(next, {
        index: index + before.length - 1,
        offset: before[before.length - 1].length,
      });
    } else save(next);
  }

  function keyDown(index: number, event: KeyboardEvent<HTMLTextAreaElement>) {
    if (
      event.defaultPrevented ||
      composing.current ||
      event.nativeEvent.isComposing ||
      event.keyCode === 229 ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      event.shiftKey
    )
      return;
    if (event.key === "Enter") {
      event.preventDefault();
      const input = event.currentTarget;
      const edit = replaceListSelection(
        items,
        index,
        input.selectionStart,
        input.selectionEnd,
        "\n",
      );
      save(edit.items, edit.focus);
    } else if (event.key === "Backspace" && items[index] === "") {
      event.preventDefault();
      const edit = removeEmptyListItem(items, index);
      if (edit) save(edit.items, edit.focus);
    }
  }

  function paste(index: number, event: ClipboardEvent<HTMLTextAreaElement>) {
    const pasted = event.clipboardData.getData("text/plain");
    // Leave single-line paste and its undo history to the native textarea.
    if (composing.current || !/[\r\n]/.test(pasted)) return;
    event.preventDefault();
    event.stopPropagation();
    const input = event.currentTarget;
    const edit = replaceListSelection(
      items,
      index,
      input.selectionStart,
      input.selectionEnd,
      pasted,
    );
    save(edit.items, edit.focus);
  }

  return (
    <div
      className="wb-inline-list nodrag nopan"
      onKeyDown={(event) => event.stopPropagation()}
    >
      <ul aria-label={m.wb_block_list()}>
        {items.map((item, index) => (
          <li key={index}>
            <span className="wb-inline-list-editor">
              <span className="wb-inline-list-measure" aria-hidden="true">
                {`${item} `}
              </span>
              <textarea
                ref={(input) => {
                  inputs.current[index] = input;
                }}
                className="nodrag nopan"
                aria-label={m.wb_list_item({ index: index + 1 })}
                placeholder={m.wb_list_item_placeholder()}
                rows={1}
                value={item}
                onChange={(event) => changeItem(index, event)}
                onKeyDown={(event) => keyDown(index, event)}
                onPaste={(event) => paste(index, event)}
                onCompositionStart={() => {
                  composing.current = true;
                }}
                onCompositionEnd={() => {
                  composing.current = false;
                }}
                onBlur={() => {
                  composing.current = false;
                }}
              />
            </span>
          </li>
        ))}
      </ul>
      <button
        type="button"
        className="wb-inline-list-add nodrag nopan"
        onClick={() => save([...items, ""], { index: items.length, offset: 0 })}
      >
        <span aria-hidden="true">+</span>
        {m.wb_list_add()}
      </button>
    </div>
  );
}
