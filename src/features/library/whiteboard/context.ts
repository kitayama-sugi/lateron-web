import { createContext } from "react";
import type { Node } from "@xyflow/react";
import type { OfficialVideoEmbed } from "../reader/official-video";
import type { OfficialReplay } from "../reader/ReaderOfficialVideo";
import type { BoardBlock } from "./blocks";
import type { Placement } from "./document";
import type { StudyCard } from "./materials";
import type { BoardLinkKind } from "./relations";

export interface LocalBoardMedia {
  videoUrl: string;
  posterUrl: string;
}
export type StudyNode = Node<
  {
    card: StudyCard;
    placement: Placement;
    sources?: StudyCard[];
    choices?: StudyCard[];
    playback?: {
      embed?: OfficialVideoEmbed;
      replay?: OfficialReplay;
      localMedia?: LocalBoardMedia;
    };
  },
  "study" | "video"
>;

export const BoardActions = createContext<{
  demo: boolean;
  canReplay: (card: StudyCard) => boolean;
  replay: (card: StudyCard) => void;
  edit: (id: string, patch: Placement) => void;
  editBlock: (id: string, blockId: string, patch: Partial<BoardBlock>) => void;
  compose: (id: string) => void;
  hide: (id: string) => void;
  connect: (source: string, target: string, kind?: BoardLinkKind) => void;
} | null>(null);
