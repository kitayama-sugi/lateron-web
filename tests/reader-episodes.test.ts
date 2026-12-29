import { describe, expect, it } from "bun:test";
import { episodeResultMatches, readReaderPlaylist } from "../src/features/library/reader/episodes";
import { createReaderMediaIndex } from "../src/features/library/reader/media";

const first = "https://www.youtube.com/watch?v=abcDEF12345&list=PLtest&index=1";
const second = "https://www.youtube.com/watch?v=ZYXwvut9876&list=PLtest&index=2";
const playlist = { platform: "youtube", id: "PLtest", title: "Series", sourceUrl: first, selectedId: "first", entries: [
  { id: "first", index: 1, title: "First", sourceUrl: first },
  { id: "second", index: 2, title: "Second", sourceUrl: second },
  { id: "repeat", index: 3, title: "Repeat", sourceUrl: first.replace("index=1", "index=3") },
] };

describe("reader episodes", () => {
  it("keeps repeated video occurrences, disabled entries and partial lists", () => {
    const result = readReaderPlaylist({ ...playlist, hasMore: true,
      entries: [...playlist.entries, { ...playlist.entries[1], id: "private", index: 4, unavailable: true }] });
    expect(result?.entries).toHaveLength(4);
    expect(result?.selectedId).toBe("first"); expect(result?.hasMore).toBe(true);
    expect(result?.entries[3]?.unavailable).toBe(true);
    expect(readReaderPlaylist({ ...playlist, selectedId: "missing" })?.selectedId).toBeNull();
  });
  it("rejects unsafe source pages, foreign playlist entries and malformed identities", () => {
    for (const sourceUrl of ["http://www.youtube.com/playlist?list=PLtest", "https://evil.test/playlist?list=PLtest",
      "https://user:pass@www.youtube.com/playlist?list=PLtest", first.replace("PLtest", "other")])
      expect(readReaderPlaylist({ ...playlist, sourceUrl })).toBeUndefined();
    expect(readReaderPlaylist({ ...playlist, entries: [playlist.entries[0], playlist.entries[0],
      { ...playlist.entries[1], sourceUrl: second.replace("PLtest", "OTHER") }, { ...playlist.entries[1], index: 1.5 }] })?.entries).toHaveLength(1);
  });
  it("matches only the selected video/part, never the previous episode's formats or subtitles", () => {
    const list = readReaderPlaylist(playlist)!;
    expect(episodeResultMatches(list, list.entries[1]!, { platform: "youtube", sourceUrl: first })).toBe(false);
    expect(episodeResultMatches(list, list.entries[1]!, { platform: "youtube", sourceUrl: second })).toBe(true);
    const bili = readReaderPlaylist({ platform: "bilibili", id: "BV17x411w7KC", sourceUrl: "https://www.bilibili.com/video/BV17x411w7KC/", entries: [
      { id: "p2", index: 2, sourceUrl: "https://www.bilibili.com/video/BV17x411w7KC/?p=2" },
    ] })!;
    expect(episodeResultMatches(bili, bili.entries[0]!, { platform: "bilibili", sourceUrl: bili.sourceUrl })).toBe(false);
    expect(episodeResultMatches(bili, bili.entries[0]!, { platform: "bilibili", sourceUrl: bili.entries[0]!.sourceUrl })).toBe(true);
  });
  it("adds a playlist without affecting old single-video indexes or other platforms", () => {
    const single = { platform: "youtube", type: "video", sourceUrl: first, media: [{ kind: "video", url: "https://cdn.test/first.mp4" }] };
    const old = createReaderMediaIndex(single, first);
    const index = createReaderMediaIndex({ ...single, playlist }, first);
    expect(index.resources).toEqual(old.resources); expect(old.playlist).toBeUndefined();
    expect(index.playlist?.entries).toHaveLength(3);
    expect(createReaderMediaIndex({ ...single, platform: "generic_web", playlist }, first).playlist).toBeUndefined();
  });
});
