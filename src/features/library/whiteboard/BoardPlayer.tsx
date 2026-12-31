import {
  Captions,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Play,
} from "lucide-react";
import * as m from "../../../paraglide/messages.js";
import type { OfficialVideoEmbed } from "../reader/official-video";
import {
  OfficialVideoFrame,
  type OfficialReplay,
} from "../reader/ReaderOfficialVideo";

export function BoardPlayer({
  embed,
  sourceUrl,
  replay,
  expanded,
  onExpand,
  drawerOpen,
  onToggleDrawer,
}: {
  embed?: OfficialVideoEmbed;
  sourceUrl: string;
  replay?: OfficialReplay;
  expanded: boolean;
  onExpand: () => void;
  drawerOpen: boolean;
  onToggleDrawer: () => void;
}) {
  return (
    <aside className="wb-player" aria-label={m.wb_player()}>
      <div className="wb-player-bar">
        <Play size={14} />
        <strong>{m.wb_player()}</strong>
        <button
          className="wb-text-button"
          type="button"
          aria-pressed={drawerOpen}
          onClick={onToggleDrawer}
        >
          <Captions size={16} />
          {m.reader_media_subtitles()}
        </button>
        <button
          className="wb-icon"
          type="button"
          aria-expanded={expanded}
          aria-label={expanded ? m.wb_collapse() : m.wb_expand()}
          title={expanded ? m.wb_collapse() : m.wb_expand()}
          onClick={onExpand}
        >
          {expanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
        </button>
      </div>
      <div className="wb-player-content" hidden={!expanded}>
        {embed && <OfficialVideoFrame embed={embed} replay={replay} />}
        {/^https?:\/\//i.test(sourceUrl) && (
          <a
            className="wb-original"
            href={sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            {m.reader_media_open_original()}
            <ExternalLink size={12} />
          </a>
        )}
      </div>
    </aside>
  );
}
