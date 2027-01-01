import { memo } from "react";
import { GripHorizontal } from "lucide-react";
import type { NodeProps } from "@xyflow/react";
import * as m from "../../../paraglide/messages.js";
import type { StudyNode } from "./context";
import { BoardPlayer } from "./BoardPlayer";
import { BoardResize } from "./BoardResize";

export const BoardVideo = memo(function BoardVideo({
  id,
  data,
  selected,
}: NodeProps<StudyNode>) {
  return (
    <>
      <BoardResize id={id} selected={!!selected} video />
      <div className="wb-video-node" data-board-video={id}>
        <div
          className="wb-video-grip"
          title={m.wb_move_video()}
          aria-label={m.wb_move_video()}
        >
          <GripHorizontal size={20} />
        </div>
        <BoardPlayer {...data.playback} />
      </div>
    </>
  );
});
