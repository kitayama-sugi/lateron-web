import { Check, GripVertical, Plus, RotateCcw, X } from "lucide-react";
import { useEffect, useMemo, useState, type DragEvent } from "react";
import * as m from "../../../paraglide/messages.js";
import { loadSubtitleCues, type ReaderSubtitle } from "../reader/subtitles";
import {
  clockTime,
  combineCues,
  trackCards,
  type StudyCard,
} from "./materials";
import { kindLabel } from "./BoardCard";

export type DrawerTab = "subtitles" | "hidden";

export function BoardDrawer({
  tab,
  setTab,
  close,
  tracks,
  baseCues,
  sourceUrl,
  hidden,
  visible,
  replay,
  canReplay,
  place,
  drag,
  endDrag,
}: {
  tab: DrawerTab;
  setTab: (tab: DrawerTab) => void;
  close: () => void;
  tracks: ReaderSubtitle[];
  baseCues: StudyCard[];
  sourceUrl: string;
  hidden: StudyCard[];
  visible: Set<string>;
  replay: (card: StudyCard) => void;
  canReplay: (card: StudyCard) => boolean;
  place: (card: StudyCard) => void;
  drag: (event: DragEvent, card: StudyCard) => void;
  endDrag: () => void;
}) {
  const [trackId, setTrackId] = useState(
    () => (tracks.find((t) => t.cues?.length) ?? tracks[0])?.id,
  );
  const selected = tracks.find((t) => t.id === trackId);
  const [loaded, setLoaded] = useState<{
    track: ReaderSubtitle;
    cards?: StudyCard[];
    failed?: boolean;
  }>();
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (tab !== "subtitles" || !selected || selected.cues?.length) return;
    const controller = new AbortController();
    setLoaded(undefined);
    void loadSubtitleCues(selected, controller.signal)
      .then((cues) => {
        if (!controller.signal.aborted)
          setLoaded({
            track: selected,
            cards: trackCards(selected, cues, sourceUrl),
          });
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setLoaded({ track: selected, failed: true });
      });
    return () => controller.abort();
  }, [tab, selected, sourceUrl, retry]);
  const cues = useMemo(() => {
    const items = selected?.cues
      ? trackCards(selected, selected.cues, sourceUrl)
      : loaded?.track === selected
        ? (loaded?.cards ?? [])
        : [];
    return combineCues([...baseCues, ...items]);
  }, [baseCues, selected, sourceUrl, loaded]);
  const loading =
    selected && !selected.cues?.length && loaded?.track !== selected;
  const items = tab === "hidden" ? hidden : cues;
  return (
    <aside
      className="wb-drawer"
      aria-label={tab === "hidden" ? m.wb_hidden() : m.reader_media_subtitles()}
    >
      <div className="wb-drawer-head">
        <button
          type="button"
          aria-pressed={tab === "subtitles"}
          onClick={() => setTab("subtitles")}
        >
          {m.reader_media_subtitles()}
        </button>
        <button
          type="button"
          aria-pressed={tab === "hidden"}
          onClick={() => setTab("hidden")}
        >
          {m.wb_hidden()} <span>{hidden.length}</span>
        </button>
        <button
          type="button"
          className="wb-icon"
          onClick={close}
          aria-label={m.library_close()}
        >
          <X size={16} />
        </button>
      </div>
      {tab === "subtitles" && tracks.length > 1 && (
        <select
          className="wb-track-select"
          aria-label={m.reader_media_subtitles()}
          value={trackId ?? ""}
          onChange={(e) => setTrackId(e.target.value)}
        >
          {tracks.map((track) => (
            <option key={track.id} value={track.id}>
              {track.label}
            </option>
          ))}
        </select>
      )}
      <div className="wb-drawer-list">
        {tab === "subtitles" && loading && (
          <p role="status">{m.wb_loading_cues()}</p>
        )}
        {tab === "subtitles" &&
          loaded?.track === selected &&
          loaded?.failed && (
            <p role="alert">
              {m.reader_media_subtitles_failed()}{" "}
              <button type="button" onClick={() => setRetry((n) => n + 1)}>
                {m.account_reload()}
              </button>
            </p>
          )}
        {!items.length && (tab === "hidden" || !loading) && (
          <p className="wb-drawer-empty">
            {tab === "hidden" ? m.wb_no_hidden() : m.wb_no_cues()}
          </p>
        )}
        {items.map((card) => {
          const added = visible.has(card.id);
          return (
            <div
              className="wb-drawer-item"
              key={card.id}
              draggable
              onDragStart={(e) => drag(e, card)}
              onDragEnd={endDrag}
            >
              <div className="wb-drawer-item-top">
                <GripVertical size={14} aria-hidden="true" />
                {card.startMs !== undefined && canReplay(card) ? (
                  <button
                    type="button"
                    className="wb-time"
                    onClick={() => replay(card)}
                  >
                    {clockTime(card.startMs)}
                  </button>
                ) : (
                  <span>{kindLabel(card)}</span>
                )}
                <button
                  type="button"
                  className="wb-icon"
                  disabled={added}
                  onClick={() => place(card)}
                  aria-label={
                    added
                      ? m.wb_on_board()
                      : tab === "hidden"
                        ? m.wb_restore()
                        : m.wb_add_to_board()
                  }
                  title={
                    added
                      ? m.wb_on_board()
                      : tab === "hidden"
                        ? m.wb_restore()
                        : m.wb_add_to_board()
                  }
                >
                  {added ? (
                    <Check size={15} />
                  ) : tab === "hidden" ? (
                    <RotateCcw size={15} />
                  ) : (
                    <Plus size={16} />
                  )}
                </button>
              </div>
              <p>{card.text || card.note || m.wb_note()}</p>
              {card.translation && (
                <p className="wb-translation">{card.translation}</p>
              )}
            </div>
          );
        })}
      </div>
    </aside>
  );
}
