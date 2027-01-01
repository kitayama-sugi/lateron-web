import { useEffect, useId, useState } from "react";
import {
  BookOpen,
  Clapperboard,
  Layers,
  Sparkles,
  StickyNote,
  Subtitles,
  Unlink,
  X,
} from "lucide-react";
import * as m from "../../../paraglide/messages.js";
import { timelineTrackLabel } from "./timeline-labels";
import { timelineOwner } from "./timeline-model";
import { timelineTrackKinds, type TimelineState, type TimelineTrackKind } from "./timeline-types";
import "./timeline.css";

export interface BoardTracksPanelProps {
  state: TimelineState;
  selected: TimelineTrackKind[];
  close: () => void;
  combine: (kinds: TimelineTrackKind[], title: string) => void;
  detach: (kind: TimelineTrackKind) => void;
}

const trackIcons = {
  frames: Clapperboard,
  subtitles: Subtitles,
  words: BookOpen,
  notes: StickyNote,
  ai: Sparkles,
};

export function BoardTracksPanel({
  state,
  selected,
  close,
  combine,
  detach,
}: BoardTracksPanelProps) {
  const fieldId = useId();
  const [chosen, setChosen] = useState<TimelineTrackKind[]>(() => [...new Set(selected)]);
  const [title, setTitle] = useState("");
  // A new selected prop is the parent's open/regroup intent, not a layout edit.
  useEffect(() => {
    const next = [...new Set(selected)];
    setChosen((previous) =>
      previous.length === next.length && previous.every((kind, index) => kind === next[index])
        ? previous
        : next,
    );
  }, [selected]);

  function toggle(kind: TimelineTrackKind, checked: boolean) {
    setChosen((previous) => checked
      ? previous.includes(kind) ? previous : [...previous, kind]
      : previous.filter((item) => item !== kind));
  }

  return (
    <aside
      className="wb-tracks-panel nowheel"
      aria-label={m.tl_tracks()}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          close();
        }
      }}
    >
      <header className="wb-tl-panel-head">
        <div>
          <Layers size={18} aria-hidden="true" />
          <h2>{m.tl_tracks()}</h2>
        </div>
        <button
          type="button"
          className="wb-tl-icon"
          aria-label={m.wb_close_panel()}
          title={m.wb_close_panel()}
          onClick={close}
        >
          <X size={17} />
        </button>
      </header>
      <div className="wb-tl-panel-scroll">
        <p className="wb-tl-panel-hint" id={`${fieldId}-hint`}>{m.tl_combine_hint()}</p>
        <fieldset className="wb-tl-track-choices" aria-describedby={`${fieldId}-hint`}>
          <legend>{m.tl_group_count({ count: chosen.length })}</legend>
          {timelineTrackKinds.map((kind) => {
            const label = timelineTrackLabel(kind);
            const Icon = trackIcons[kind];
            const owner = timelineOwner(state, kind);
            const group = state.groups.find((candidate) => candidate.id === owner);
            const status = group ? group.title || m.tl_title() : m.tl_independent();
            return (
              <div key={kind} className="wb-tl-track-choice" data-checked={chosen.includes(kind) || undefined}>
                <label>
                  <input
                    type="checkbox"
                    checked={chosen.includes(kind)}
                    aria-label={`${m.tl_tracks()} · ${label}`}
                    aria-describedby={`${fieldId}-${kind}-owner`}
                    onChange={(event) => toggle(kind, event.target.checked)}
                  />
                  <Icon size={17} aria-hidden="true" />
                  <span>
                    <strong>{label}</strong>
                    <small id={`${fieldId}-${kind}-owner`} title={status}>{status}</small>
                  </span>
                </label>
                {group && (
                  <button
                    type="button"
                    className="wb-tl-icon"
                    aria-label={m.tl_detach_named({ name: label })}
                    title={m.tl_detach_named({ name: label })}
                    onClick={() => detach(kind)}
                  >
                    <Unlink size={15} />
                  </button>
                )}
              </div>
            );
          })}
        </fieldset>
        <label className="wb-tl-group-name" htmlFor={`${fieldId}-name`}>
          <span>{m.tl_group_name()}</span>
          <input
            id={`${fieldId}-name`}
            type="text"
            value={title}
            placeholder={m.tl_custom_group()}
            onChange={(event) => setTitle(event.target.value)}
          />
        </label>
        <button
          type="button"
          className="wb-tl-combine"
          aria-label={m.tl_combine()}
          disabled={chosen.length < 2}
          onClick={() => {
            if (chosen.length >= 2) combine([...chosen], title.trim() || m.tl_custom_group());
          }}
        >
          <Layers size={16} aria-hidden="true" />
          {m.tl_combine()}
        </button>
      </div>
    </aside>
  );
}
