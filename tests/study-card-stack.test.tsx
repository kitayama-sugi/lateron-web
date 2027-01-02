import { expect, it } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import * as m from "../src/paraglide/messages.js";
import { StudyCardStack } from "../src/features/library/reader/StudyCardStack";
import {
  arrangeStudyTranscript,
  studyStackCards,
} from "../src/features/library/reader/study-transcript";
import type { StudyCard } from "../src/features/library/reader/study-materials";

const cue: StudyCard = {
  id: "cue",
  kind: "frame",
  startMs: 4000,
  endMs: 8000,
  text: "One cycle takes one second.",
  translation: "一个周期持续一秒。",
};
const frame: StudyCard = {
  id: "frame",
  kind: "frame",
  startMs: 5000,
  text: cue.text,
  imageUrl: "/preview/period.jpg",
  note: "Keep this captured-frame annotation.",
};
const secondFrame: StudyCard = {
  ...frame,
  id: "frame:detail",
  startMs: 6500,
  imageUrl: "/preview/period-detail.jpg",
};
const word: StudyCard = {
  id: "word",
  kind: "word",
  startMs: 4000,
  text: "cycle",
  meaning: "A complete repetition",
  sentence: cue.text,
  translation: cue.translation,
};
const sentence: StudyCard = {
  id: "sentence:saved",
  kind: "highlight",
  startMs: 4000,
  text: cue.text,
  translation: cue.translation,
  note: "Keep the saved personal annotation.",
};
const legacy: StudyCard = {
  id: "article-note",
  kind: "note",
  text: "",
  note: "An existing untimed note.",
};

function stack(
  side: "left" | "right",
  open = false,
  items = [frame, secondFrame, word, sentence, legacy],
) {
  return renderToStaticMarkup(
    <StudyCardStack
      items={items}
      side={side}
      cue={cue}
      open={open}
      onToggle={() => {}}
      onClose={() => {}}
      onSeek={() => {}}
      onImage={() => {}}
    />,
  );
}

it("deduplicates cards without changing source records", () => {
  const items = [frame, frame, secondFrame];
  const cards = studyStackCards(items);
  expect(cards).toEqual([frame, secondFrame]);
  expect(cards[0]).toBe(frame);
  expect(cards[0].note).toBe("Keep this captured-frame annotation.");
  expect(items).toEqual([frame, frame, secondFrame]);
});

it("keeps frame annotations out of the right-hand word and sentence group", () => {
  const quote = { ...sentence, note: undefined };
  const bodyHighlight = { ...quote, id: "mark:plain" };
  const result = arrangeStudyTranscript(
    [cue],
    [frame],
    [word],
    [quote, bodyHighlight],
  );
  expect(result.rows[0].frames).toEqual([frame]);
  expect(result.rows[0].frames[0].note).toBe(frame.note);
  expect(result.rows[0].notes).toEqual([word, quote]);
});

it("renders multiple frames as a separate left-hand stack", () => {
  const html = stack("left");
  expect(html).toContain('data-side="left"');
  expect(html.match(/class="study-frame-layer"/g)).toHaveLength(2);
  expect(html.match(/data-study-card=/g)).toHaveLength(2);
  expect(html.match(/data-study-frame=/g)).toHaveLength(2);
  expect(html).not.toContain("data-study-note=");
  expect(html).not.toContain('class="study-stack-card-top"');
  expect(html).not.toContain('class="study-card-text"');
  expect(html).toContain('class="study-frame-time"');
  expect(html).toContain(m.study_stack_open({ count: "2" }));
});

it("renders words and sentences on the right without pictures or extra prompt text", () => {
  const html = stack("right");
  expect(html).toContain('data-side="right"');
  expect(html.match(/class="study-stack-layer"/g)).toHaveLength(3);
  expect(html.match(/data-study-card=/g)).toHaveLength(3);
  expect(html).not.toContain("data-study-frame=");
  expect(html).not.toContain('class="study-stack-preview-image"');
  expect(html).not.toMatch(/study-stack-caption|study-stack-hint/);
  expect(html).toContain('class="study-stack-control" aria-hidden="true"');
  expect(html).toContain('aria-expanded="false"');
  expect(html).toContain(sentence.note!);
  expect(html).toContain(legacy.note!);
});

it("keeps expanded frames on the left with replay and image controls", () => {
  const html = stack("left", true);
  expect(html).toContain('data-side="left"');
  expect(html).toContain('data-open="true"');
  expect(html).toContain('aria-expanded="true"');
  expect(html.match(/class="study-frames-expanded"[^>]*>/)?.[0]).not.toContain(
    'hidden=""',
  );
  expect(html).toContain('class="study-frame-image-action"');
  expect(html).toContain(m.study_play_at({ time: "0:05" }));
  expect(html).not.toContain(word.meaning!);
});

it("does not invent extra layers or render empty stacks", () => {
  expect(
    stack("right", false, [word]).match(/class="study-stack-layer"/g),
  ).toHaveLength(1);
  expect(stack("left", false, [word])).toBe("");
  expect(stack("right", false, [frame])).toBe("");
});
