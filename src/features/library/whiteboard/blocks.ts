import * as m from "../../../paraglide/messages.js";
import { frameUrl, type StudyCard } from "./materials";

/** Content blocks are deliberately independent of the card and canvas geometry. */
export const blockTypes = [
  "heading",
  "text",
  "quote",
  "translation",
  "image",
  "vocabulary",
  "note",
  "source",
  "list",
  "tags",
  "divider",
  "ai",
] as const;
export type BlockType = (typeof blockTypes)[number];
export type CardTone = "paper" | "warm" | "blue" | "clear";
export type CardLayout = "stack" | "columns" | "media";
export interface BoardBlock {
  id: string;
  type: BlockType;
  text: string;
  detail?: string;
  url?: string;
  startMs?: number;
  style?: "plain" | "serif" | "hand";
  emphasis?: boolean;
  example?: boolean;
}
export interface BoardComposition {
  label: string;
  layout: CardLayout;
  tone: CardTone;
  blocks: BoardBlock[];
}
export type TemplateId =
  "knowledge" | "quote" | "vocabulary" | "note" | "ai" | "frame" | "blank";
export const templateIds: TemplateId[] = [
  "knowledge",
  "quote",
  "vocabulary",
  "note",
  "ai",
  "frame",
  "blank",
];

export function blockLabel(type: BlockType) {
  const labels: Record<BlockType, () => string> = {
    heading: m.wb_block_heading,
    text: m.wb_block_text,
    quote: m.wb_block_quote,
    translation: m.wb_block_translation,
    image: m.wb_block_image,
    vocabulary: m.wb_block_vocabulary,
    note: m.wb_block_note,
    source: m.wb_block_source,
    list: m.wb_block_list,
    tags: m.wb_block_tags,
    divider: m.wb_block_divider,
    ai: m.wb_block_ai,
  };
  return labels[type]();
}

export function templateLabel(type: TemplateId) {
  const labels: Record<TemplateId, () => string> = {
    knowledge: m.wb_template_knowledge,
    quote: m.wb_template_quote,
    vocabulary: m.wb_template_vocabulary,
    note: m.wb_template_note,
    ai: m.wb_template_ai,
    frame: m.wb_template_frame,
    blank: m.wb_template_blank,
  };
  return labels[type]();
}

export function createBlock(type: BlockType, id: string): BoardBlock {
  const block: BoardBlock = { id, type, text: "" };
  switch (type) {
    case "heading":
      return { ...block, text: m.wb_heading_hint(), style: "serif" };
    case "text":
      return { ...block, text: m.wb_text_hint() };
    case "quote":
      return { ...block, text: m.wb_quote_hint(), style: "serif" };
    case "translation":
      return { ...block, text: m.wb_translation_hint() };
    case "vocabulary":
      return { ...block, text: "retrieval", detail: "/rɪˈtriːvəl/ · n." };
    case "note":
      return { ...block, style: "hand" };
    case "source":
      return { ...block, text: m.wb_source_hint() };
    case "list":
      return { ...block, text: m.wb_list_hint() };
    case "tags":
      return { ...block, text: m.wb_tag_hint() };
    default:
      return block;
  }
}

export function createComposition(
  template: TemplateId,
  id: string,
): BoardComposition {
  let index = 0;
  const block = (type: BlockType, patch: Partial<BoardBlock> = {}) => ({
    ...createBlock(type, `${id}:block:${index++}`),
    ...patch,
  });
  const base = {
    label: templateLabel(template),
    layout: "stack" as CardLayout,
    tone: "paper" as CardTone,
  };
  switch (template) {
    case "knowledge":
      return {
        ...base,
        layout: "media",
        blocks: [
          block("image"),
          block("heading"),
          block("text"),
          block("source"),
        ],
      };
    case "quote":
      return {
        ...base,
        tone: "warm",
        blocks: [
          block("quote"),
          block("translation"),
          block("divider"),
          block("note"),
        ],
      };
    case "vocabulary":
      return {
        ...base,
        blocks: [
          block("vocabulary"),
          block("translation"),
          block("text", { style: "serif" }),
          block("source"),
        ],
      };
    case "note":
      return { ...base, tone: "warm", blocks: [block("note"), block("tags")] };
    case "ai":
      return { ...base, tone: "blue", blocks: [block("ai")] };
    case "frame":
      return {
        ...base,
        blocks: [
          block("image"),
          block("text", { text: m.wb_frame_description() }),
          block("note"),
          block("source"),
        ],
      };
    case "blank":
      return { ...base, blocks: [] };
  }
}

export function compositionForCard(
  card: StudyCard,
  placement: {
    composition?: BoardComposition;
    note?: string;
    ai?: boolean;
    answer?: string;
    example?: boolean;
  },
): BoardComposition {
  if (placement.composition) return placement.composition;
  const blocks: BoardBlock[] = [];
  const add = (
    type: BlockType,
    text: string,
    patch: Partial<BoardBlock> = {},
  ) =>
    blocks.push({
      id: `${card.id}:block:${blocks.length}`,
      type,
      text,
      ...patch,
    });
  const note = placement.note ?? card.note ?? "";
  if (card.imageUrl) add("image", "", { url: card.imageUrl });
  if (card.kind === "word") {
    add("vocabulary", card.text);
    if (card.meaning) add("translation", card.meaning);
    if (card.sentence) add("text", card.sentence, { style: "serif" });
  } else if (card.kind === "chapter") {
    add("heading", card.text, { style: "serif" });
  } else if (card.kind !== "note" && card.kind !== "timestamp" && card.text) {
    add(card.kind === "highlight" ? "quote" : "text", card.text, {
      style: card.kind === "highlight" ? "serif" : "plain",
    });
  }
  if (card.translation) add("translation", card.translation);
  if (card.kind === "note" && placement.ai) {
    add("ai", note, { detail: placement.answer, example: placement.example });
  } else if (
    card.kind === "note" ||
    card.kind === "frame" ||
    card.kind === "timestamp"
  ) {
    add("note", note, { style: "hand" });
  } else if (note) add("text", note);
  if (card.startMs !== undefined || card.sourceUrl) {
    add("source", "", { startMs: card.startMs, url: card.sourceUrl });
  }
  return {
    label: "",
    layout: "stack",
    tone:
      card.kind === "highlight" || card.kind === "note"
        ? "warm"
        : card.kind === "answer"
          ? "blue"
          : "paper",
    blocks,
  };
}

export function updateBlock(
  composition: BoardComposition,
  block: BoardBlock,
): BoardComposition {
  return {
    ...composition,
    blocks: composition.blocks.map((item) =>
      item.id === block.id ? block : item,
    ),
  };
}
export function removeBlock(
  composition: BoardComposition,
  id: string,
): BoardComposition {
  return {
    ...composition,
    blocks: composition.blocks.filter((item) => item.id !== id),
  };
}
export function reorderBlocks(
  composition: BoardComposition,
  from: string,
  to: string,
): BoardComposition {
  const start = composition.blocks.findIndex((block) => block.id === from);
  const end = composition.blocks.findIndex((block) => block.id === to);
  if (start < 0 || end < 0 || start === end) return composition;
  const blocks = [...composition.blocks];
  blocks.splice(end, 0, blocks.splice(start, 1)[0]!);
  return { ...composition, blocks };
}
export function compositionText(composition: BoardComposition) {
  return composition.blocks
    .filter(
      (block) =>
        block.type !== "image" &&
        block.type !== "source" &&
        block.type !== "divider",
    )
    .flatMap((block) => [block.text, block.type === "ai" ? block.detail : ""])
    .filter(Boolean)
    .join("\n");
}

/** Use the edited blocks, not stale source text, when a card is linked to AI. */
export function cardWithComposition(
  card: StudyCard,
  composition?: BoardComposition,
): StudyCard {
  if (!composition) return card;
  return {
    ...card,
    text: compositionText(composition),
    note: composition.blocks
      .filter((b) => b.type === "note")
      .map((b) => b.text)
      .join("\n"),
    translation: undefined,
    sentence: undefined,
    meaning: undefined,
    imageUrl: composition.blocks.find((b) => b.type === "image" && b.url)?.url,
  };
}

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
export function decodeComposition(
  value: unknown,
): BoardComposition | undefined {
  if (
    !object(value) ||
    !Array.isArray(value.blocks) ||
    value.blocks.length > 80
  )
    return;
  const ids = new Set<string>();
  const blocks: BoardBlock[] = [];
  for (const row of value.blocks) {
    if (
      !object(row) ||
      typeof row.id !== "string" ||
      !row.id ||
      ids.has(row.id) ||
      !blockTypes.includes(row.type as BlockType) ||
      typeof row.text !== "string"
    )
      return;
    ids.add(row.id);
    blocks.push({
      id: row.id,
      type: row.type as BlockType,
      text: row.text,
      detail: typeof row.detail === "string" ? row.detail : undefined,
      url: frameUrl(row.url),
      startMs:
        typeof row.startMs === "number" &&
        Number.isSafeInteger(row.startMs) &&
        row.startMs >= 0
          ? row.startMs
          : undefined,
      style:
        row.style === "plain" || row.style === "serif" || row.style === "hand"
          ? row.style
          : undefined,
      emphasis: typeof row.emphasis === "boolean" ? row.emphasis : undefined,
      example: typeof row.example === "boolean" ? row.example : undefined,
    });
  }
  return {
    label: typeof value.label === "string" ? value.label : "",
    layout:
      value.layout === "columns" || value.layout === "media"
        ? value.layout
        : "stack",
    tone:
      value.tone === "warm" || value.tone === "blue" || value.tone === "clear"
        ? value.tone
        : "paper",
    blocks,
  };
}
