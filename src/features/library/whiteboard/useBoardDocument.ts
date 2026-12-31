import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { readLocalValue, writeLocalValue } from "../storage";
import { decodeDocument, type BoardDocument } from "./document";

export function useBoardDocument(key: string | null) {
  const [doc, setDoc] = useState(() =>
    decodeDocument(key ? readLocalValue(key).value : null),
  );
  const [saved, setSaved] = useState(true);
  const current = useRef(doc);
  const currentKey = useRef(key);
  const unsaved = useRef(false);

  // A verified account can become available just after its library has loaded.
  useLayoutEffect(() => {
    if (currentKey.current === key) return;
    const stored = decodeDocument(key ? readLocalValue(key).value : null);
    if (!currentKey.current && key && unsaved.current) {
      stored.entries = { ...stored.entries, ...current.current.entries };
      stored.links = [...stored.links, ...current.current.links];
      stored.viewport = current.current.viewport ?? stored.viewport;
      unsaved.current = !writeLocalValue(key, JSON.stringify(stored));
    } else {
      unsaved.current = false;
    }
    currentKey.current = key;
    current.current = stored;
    setDoc(stored);
    setSaved(!unsaved.current);
  }, [key]);

  const update = useCallback(
    (change: (value: BoardDocument) => BoardDocument) => {
      let base = current.current;
      if (key && !unsaved.current) {
        const latest = readLocalValue(key);
        if (latest.ok) base = decodeDocument(latest.value);
      }
      const next = change(base);
      current.current = next;
      setDoc(next);
      const ok = Boolean(key && writeLocalValue(key, JSON.stringify(next)));
      unsaved.current = !ok;
      setSaved(ok);
    },
    [key],
  );

  useEffect(() => {
    function sync(event: StorageEvent) {
      if (
        !key ||
        event.storageArea !== window.localStorage ||
        (event.key !== key && event.key !== null) ||
        unsaved.current
      )
        return;
      const latest = decodeDocument(readLocalValue(key).value);
      current.current = latest;
      setDoc(latest);
    }
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [key]);
  return { doc, update, saved };
}
