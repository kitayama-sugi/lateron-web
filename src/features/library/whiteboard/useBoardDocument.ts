import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { readLocalValue, writeLocalValue } from "../storage";
import { decodeDocument, emptyDocument, type BoardDocument } from "./document";

interface BoardSnapshot {
  doc: BoardDocument;
  serialized: string | null;
}
const empty = emptyDocument();

/** Own writes retain content identity; only a genuinely newer snapshot is decoded. */
export function readBoardSnapshot(
  current: BoardSnapshot,
  serialized: string | null,
  initial: BoardDocument = empty,
): BoardSnapshot {
  if (current.serialized === serialized) return current;
  return {
    doc: serialized === null ? initial : decodeDocument(serialized),
    serialized,
  };
}

export function useBoardDocument(
  key: string | null,
  initial: BoardDocument = empty,
) {
  const [loaded] = useState<BoardSnapshot>(() => {
    const serialized = key ? readLocalValue(key).value : null;
    return {
      doc: serialized === null ? initial : decodeDocument(serialized),
      serialized,
    };
  });
  const [doc, setDoc] = useState(loaded.doc);
  const [saved, setSaved] = useState(true);
  const current = useRef(loaded);
  const currentKey = useRef(key);
  const seed = useRef(initial);
  seed.current = initial;
  const unsaved = useRef(false);

  // A verified account can become available just after its library has loaded.
  useLayoutEffect(() => {
    if (currentKey.current === key) return;
    let serialized = key ? readLocalValue(key).value : null;
    let stored = serialized === null ? initial : decodeDocument(serialized);
    if (!currentKey.current && key && unsaved.current) {
      stored = {
        ...stored,
        entries: { ...stored.entries, ...current.current.doc.entries },
        links: [...stored.links, ...current.current.doc.links],
        viewport: current.current.doc.viewport ?? stored.viewport,
        timeline: current.current.doc.timeline ?? stored.timeline,
      };
      const next = JSON.stringify(stored);
      unsaved.current = !writeLocalValue(key, next);
      if (!unsaved.current) serialized = next;
    } else {
      unsaved.current = false;
    }
    currentKey.current = key;
    current.current = { doc: stored, serialized };
    setDoc(stored);
    setSaved(!unsaved.current);
  }, [key, initial]);

  const update = useCallback(
    (change: (value: BoardDocument) => BoardDocument) => {
      let base = current.current;
      if (key && !unsaved.current) {
        const latest = readLocalValue(key);
        if (latest.ok)
          base = readBoardSnapshot(base, latest.value, seed.current);
      }
      const next = change(base.doc);
      if (next === base.doc && !unsaved.current) {
        current.current = base;
        setDoc(base.doc);
        return;
      }
      const serialized = JSON.stringify(next);
      const ok = Boolean(key && writeLocalValue(key, serialized));
      current.current = {
        doc: next,
        serialized: ok ? serialized : base.serialized,
      };
      setDoc(next);
      unsaved.current = !ok;
      setSaved(ok);
    },
    [key],
  );

  useEffect(() => {
    function sync(event: StorageEvent) {
      if (!key || (event.key !== key && event.key !== null) || unsaved.current)
        return;
      try {
        if (event.storageArea !== window.localStorage) return;
      } catch {
        return;
      }
      const stored = readLocalValue(key);
      if (!stored.ok) return;
      const latest = readBoardSnapshot(
        current.current,
        stored.value,
        seed.current,
      );
      if (latest === current.current) return;
      current.current = latest;
      setDoc(latest.doc);
    }
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [key]);
  return { doc, update, saved };
}
