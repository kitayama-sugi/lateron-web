import { NodeResizer } from "@xyflow/react";
import { useContext } from "react";
import { BoardActions } from "./context";

/** Edges resize one axis; corners resize both, with no enforced aspect ratio. */
export function BoardResize({
  id,
  selected,
  video = false,
}: {
  id: string;
  selected: boolean;
  video?: boolean;
}) {
  const actions = useContext(BoardActions)!;
  return (
    <NodeResizer
      isVisible={selected}
      minWidth={video ? 320 : 160}
      minHeight={video ? 160 : 80}
      maxWidth={2400}
      maxHeight={2400}
      keepAspectRatio={false}
      handleClassName="wb-resize-handle"
      lineClassName="wb-resize-edge"
      onResizeEnd={(_event, { x, y, width, height }) =>
        actions.edit(id, {
          position: { x, y },
          size: { width, height },
        })
      }
    />
  );
}
