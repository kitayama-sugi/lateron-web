import type { ReaderMediaIndex } from "./media";
import { ReaderOfficialVideo } from "./ReaderOfficialVideo";

export function ReaderEpisodeVideo({
  mediaIndex,
}: {
  mediaIndex: ReaderMediaIndex;
}) {
  return (
    <ReaderOfficialVideo
      key={mediaIndex.canonicalUrl}
      mediaIndex={mediaIndex}
    />
  );
}
