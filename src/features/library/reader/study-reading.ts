import type { ReaderMarkdownBlock } from "./markdown";
import type { StudyCard } from "./study-materials";

const normalized = (text: string) =>
  text.normalize("NFKC").replace(/\s+/g, " ").trim();
const leadingTime = /^\[?(?:\d{1,3}:)?\d+:[0-5]\d(?:\.\d{1,3})?\]?\s*/;

export function studyExtraBlocks(
  blocks: readonly ReaderMarkdownBlock[],
  cues: readonly StudyCard[],
): readonly ReaderMarkdownBlock[] {
  if (!cues.length) return blocks;
  const fragments = new Map<string, string[]>();
  for (const cue of cues) {
    for (const raw of [cue.text, cue.translation]) {
      const text = raw && normalized(raw);
      if (!text) continue;
      const group = fragments.get(text[0]) ?? [];
      if (!group.includes(text)) group.push(text);
      fragments.set(text[0], group);
    }
  }
  for (const group of fragments.values())
    group.sort((a, b) => b.length - a.length);

  function onlyCaptions(text: string) {
    let rest = normalized(text);
    if (!rest) return false;
    let matched = false;
    while (rest) {
      const match = fragments
        .get(rest[0])
        ?.find(
          (fragment) =>
            rest.startsWith(fragment) &&
            (rest.length === fragment.length || rest[fragment.length] === " "),
        );
      if (match) {
        matched = true;
        rest = rest.slice(match.length).trimStart();
        continue;
      }
      const time = rest.match(leadingTime);
      if (!time) return false;
      rest = rest.slice(time[0].length).trimStart();
    }
    return matched;
  }

  const omit = blocks.map(
    (block) =>
      !block.heading &&
      !block.media &&
      !block.inlineImages.length &&
      onlyCaptions(block.text),
  );
  for (let index = 0; index < blocks.length; index += 1) {
    const heading = blocks[index].heading;
    if (
      !heading ||
      !/^(?:Transcript|Captions|字幕|文字稿)(?:\s|[（(]|$)/i.test(
        heading.title.trim(),
      )
    )
      continue;
    let hasContent = false;
    for (let next = index + 1; next < blocks.length; next += 1) {
      const block = blocks[next];
      if (block.heading && block.heading.level <= heading.level) break;
      if (
        !omit[next] &&
        (block.text.trim() || block.media || block.inlineImages.length)
      ) {
        hasContent = true;
        break;
      }
    }
    if (!hasContent) omit[index] = true;
  }
  // Keep every slot and index. Existing annotations still refer to the same
  // original block; only duplicate on-screen text is suppressed.
  return blocks.map((block, index) =>
    omit[index]
      ? {
          ...block,
          html: "",
          text: "",
          heading: undefined,
          media: undefined,
          inlineImages: [],
          inlineUrls: [],
        }
      : block,
  );
}
