import { expect, it } from "bun:test";
import { studyExtraBlocks } from "../src/features/library/reader/study-reading";
import type { ReaderMarkdownBlock } from "../src/features/library/reader/markdown";
import type { StudyCard } from "../src/features/library/reader/study-materials";

const cue = (text: string, translation?: string): StudyCard => ({
  id: text,
  kind: "frame",
  text,
  translation,
});
const block = (
  text: string,
  heading?: ReaderMarkdownBlock["heading"],
): ReaderMarkdownBlock => ({
  text,
  html: `<p>${text}</p>`,
  heading,
  inlineUrls: [],
  inlineImages: [],
});

it("removes only repeated caption paragraphs and retains their original block slots", () => {
  const blocks = [
    block("About this lesson", { level: 2, title: "About this lesson" }),
    block("One cycle."),
    block("一个周期。"),
    block("An explanation that is not a caption."),
  ];
  const result = studyExtraBlocks(blocks, [cue("One cycle.", "一个周期。")]);
  expect(result).toHaveLength(blocks.length);
  expect(result[0]).toBe(blocks[0]);
  expect(result[1].html).toBe("");
  expect(result[2].text).toBe("");
  expect(result[3]).toBe(blocks[3]);
  expect(blocks[1].html).toBe("<p>One cycle.</p>");
});

it("recognizes paired, consecutive and timestamped caption paragraphs", () => {
  const blocks = [
    block("One cycle. 一个周期。"),
    block("[0:00] One cycle. [0:04] Two samples."),
    block("One cycle. Two samples."),
  ];
  const result = studyExtraBlocks(blocks, [
    cue("One cycle.", "一个周期。"),
    cue("Two samples."),
  ]);
  expect(result.every((item) => !item.html)).toBe(true);
});

it("preserves paragraphs that combine a caption with additional commentary", () => {
  const blocks = [
    block("One cycle. Here is why that matters."),
    block("One cycle is not the same sentence."),
  ];
  const result = studyExtraBlocks(blocks, [cue("One cycle.")]);
  expect(result).toEqual(blocks);
  expect(result[0]).toBe(blocks[0]);
});

it("does not remove images or media attached to caption text", () => {
  const image = {
    ...block("One cycle."),
    inlineImages: [{ url: "/picture.jpg" }],
  };
  const video = {
    ...block("One cycle."),
    media: { url: "/movie.mp4", kindHint: "video" as const },
  };
  expect(studyExtraBlocks([image, video], [cue("One cycle.")])).toEqual([
    image,
    video,
  ]);
});

it("removes an empty transcript heading without removing unrelated headings or descriptions", () => {
  const blocks = [
    block("Transcript (English)", { level: 2, title: "Transcript (English)" }),
    block("One cycle."),
    block("Notes", { level: 2, title: "Notes" }),
    block("Keep this explanation."),
  ];
  const result = studyExtraBlocks(blocks, [cue("One cycle.")]);
  expect(result[0].heading).toBeUndefined();
  expect(result[0].html).toBe("");
  expect(result[2]).toBe(blocks[2]);
  expect(result[3]).toBe(blocks[3]);
});

it("keeps the entire original body when no captions are available", () => {
  const blocks = [block("The full original article.")];
  expect(studyExtraBlocks(blocks, [])).toBe(blocks);
});
