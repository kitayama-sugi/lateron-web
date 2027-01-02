import { describe, expect, it } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { StudyTranscript } from "../src/features/library/reader/StudyTranscript";
import {
  arrangeStudyTranscript,
  cueAtTime,
} from "../src/features/library/reader/study-transcript";
import type { StudyCard } from "../src/features/library/reader/study-materials";

const cues: StudyCard[] = [
  {
    id: "first",
    kind: "frame",
    startMs: 1000,
    endMs: 2000,
    text: "The first cycle.",
    translation: "第一个周期。",
  },
  {
    id: "second",
    kind: "frame",
    startMs: 3000,
    endMs: 4000,
    text: "Take a sample.",
    translation: "取一个采样点。",
  },
  {
    id: "third",
    kind: "frame",
    startMs: 5000,
    endMs: 6000,
    text: "The final cycle.",
  },
];
const frame = (id: string, startMs?: number): StudyCard => ({
  id,
  kind: "frame",
  text: "Captured image",
  startMs,
  imageUrl: "/preview/period.jpg",
});
const note = (id: string, text: string, startMs?: number): StudyCard => ({
  id,
  kind: "timestamp",
  text,
  startMs,
  note: "A complete thought about this passage.",
});

describe("subtitle-aligned marginalia", () => {
  it("tracks playback within a cue, without highlighting subtitle gaps", () => {
    expect(cueAtTime(cues, null)).toBeUndefined();
    expect(cueAtTime(cues, 999)).toBeUndefined();
    expect(cueAtTime(cues, 1000)?.id).toBe("first");
    expect(cueAtTime(cues, 1999)?.id).toBe("first");
    expect(cueAtTime(cues, 2000)).toBeUndefined();
    expect(cueAtTime(cues, 3000)?.id).toBe("second");
    expect(cueAtTime(cues, 6000)).toBeUndefined();
    expect(cueAtTime([], 1000)).toBeUndefined();
  });

  it("keeps every frame aligned, including gaps and multiple frames for one cue", () => {
    const frames = [
      frame("before", 0),
      frame("inside", 1500),
      frame("gap", 2500),
      frame("boundary", 3000),
      frame("after", 7000),
    ];
    const { rows, unanchored } = arrangeStudyTranscript(cues, frames, [], []);
    expect(rows.map((row) => row.frames.map((item) => item.id))).toEqual([
      ["before", "inside", "gap"],
      ["boundary"],
      ["after"],
    ]);
    expect(unanchored.frames).toEqual([]);
    expect(rows.map((row) => row.cue)).toEqual(cues);
    expect(frames[0].startMs).toBe(0);
  });

  it("pairs words, thoughts and frame notes with the same sentence", () => {
    const annotated = {
      ...frame("capture", 3500),
      note: "Look at this point.",
    };
    const word: StudyCard = {
      id: "word",
      kind: "word",
      text: "sample",
      startMs: 3000,
      meaning: "A measurement",
    };
    const thought = note("thought", "Take a sample.", 3000);
    const { rows } = arrangeStudyTranscript(
      cues,
      [annotated],
      [word],
      [thought],
    );
    expect(rows[1].frames).toEqual([annotated]);
    expect(rows[1].notes).toEqual([word, thought]);
    expect(rows[1].frames[0].note).toBe(annotated.note);
    expect(rows[0].notes).toEqual([]);
    expect(rows[2].notes).toEqual([]);
  });

  it("anchors untimed unique quotes but leaves ambiguous or general notes unattached", () => {
    const unique = note("unique", "取一个采样点");
    const ambiguous = note("ambiguous", "cycle");
    const general = { ...note("general", ""), kind: "note" as const };
    const highlight: StudyCard = {
      id: "highlight",
      kind: "highlight",
      text: "Take a sample.",
      startMs: 3000,
    };
    const { rows, unanchored } = arrangeStudyTranscript(
      cues,
      [],
      [],
      [unique, ambiguous, general, highlight],
    );
    expect(rows[1].notes).toEqual([unique]);
    expect(unanchored.notes).toEqual([ambiguous, general]);
    expect(rows.flatMap((row) => row.notes)).not.toContain(highlight);
  });

  it("retains frames and notes when no subtitles are available", () => {
    const captured = frame("capture", 5000);
    const saved = note("saved", "A note", 5000);
    const { rows, unanchored } = arrangeStudyTranscript(
      [],
      [captured],
      [],
      [saved],
    );
    expect(rows).toEqual([]);
    expect(unanchored.frames).toEqual([captured]);
    expect(unanchored.notes).toEqual([saved]);
  });
});

it("renders the entire bilingual transcript with inline marginalia and no search or separate sections", () => {
  const full: StudyCard[] = Array.from({ length: 140 }, (_, index) => ({
    id: `cue-${index}`,
    kind: "frame",
    startMs: index * 1000,
    endMs: (index + 1) * 1000,
    text: `Caption number ${index}.`,
    translation: `第 ${index} 句字幕。`,
  }));
  const captured = frame("capture", 120500);
  const word: StudyCard = {
    id: "word",
    kind: "word",
    text: "number",
    meaning: "A numerical value",
    startMs: 120000,
  };
  const thought = note("thought", "Caption number 120.", 120000);
  const html = renderToStaticMarkup(
    <StudyTranscript
      cues={full}
      frames={[captured]}
      words={[word]}
      notes={[thought]}
      current={full[120]}
      onSeek={() => {}}
      onWord={() => {}}
      onImage={() => {}}
    />,
  );
  const rows = [
    ...html.matchAll(
      /<article\b[^>]*data-study-cue="([^"]+)"[^>]*>([\s\S]*?)<\/article>/g,
    ),
  ];
  expect(rows).toHaveLength(140);
  expect(html.match(/data-study-sentence=/g)).toHaveLength(140);
  expect(html).toContain("Caption number 139.");
  expect(html).toContain("第 139 句字幕。");
  expect(html).not.toMatch(
    /<input|<select|<details|<h2|study-filters|study-transcript-section/,
  );
  expect(html.match(/aria-current="time"/g)).toHaveLength(1);
  expect(rows[120][2]).toContain('data-study-frame="capture"');
  expect(rows[120][2]).toContain('data-study-note="word"');
  expect(rows[120][2]).toContain('data-study-note="thought"');
  expect(rows[120][2]).toContain(thought.note!);
  expect(rows[119][2]).not.toContain("data-study-frame");
  expect(rows[121][2]).not.toContain("data-study-note");
});

it("shows untimed notes without inventing a playback timestamp", () => {
  const html = renderToStaticMarkup(
    <StudyTranscript
      cues={[]}
      frames={[]}
      words={[]}
      notes={[note("general", "")]}
      current={undefined}
      onSeek={() => {}}
      onWord={() => {}}
      onImage={() => {}}
    />,
  );
  expect(html).toContain('class="study-empty"');
  expect(html).toContain('class="study-cue study-unanchored"');
  expect(html).toContain('data-study-note="general"');
  expect(html).toContain('class="study-stack-toggle"');
  expect(html).not.toContain('class="study-stack-replay"');
  expect(html).not.toContain("<time");
});
