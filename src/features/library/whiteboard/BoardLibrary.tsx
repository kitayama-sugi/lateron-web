import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  BookOpen,
  Clapperboard,
  GripVertical,
  ImageIcon,
  List,
  Minus,
  PanelsTopLeft,
  Plus,
  Quote,
  Sparkles,
  StickyNote,
  Tag,
  Text,
  Trash2,
  Type,
  X,
  Link,
} from "lucide-react";
import { useEffect, useRef, useState, type DragEvent } from "react";
import * as m from "../../../paraglide/messages.js";
import {
  blockLabel,
  blockTypes,
  compositionForCard,
  createComposition,
  reorderBlocks,
  templateIds,
  templateLabel,
  type BlockType,
  type BoardBlock,
  type BoardComposition,
  type CardLayout,
  type CardTone,
  type TemplateId,
} from "./blocks";
import type { StudyNode } from "./context";
import type { CardSize, Placement } from "./document";

export type LibraryDrag =
  | { type: "template"; template: TemplateId }
  | { type: "block"; block: BlockType };
export type LibraryTab = "library" | "compose";
const blockIcons = {
  heading: Type,
  text: Text,
  quote: Quote,
  translation: BookOpen,
  image: ImageIcon,
  vocabulary: BookOpen,
  note: StickyNote,
  source: Link,
  list: List,
  tags: Tag,
  divider: Minus,
  ai: Sparkles,
};
const templateIcons = {
  knowledge: ImageIcon,
  quote: Quote,
  vocabulary: BookOpen,
  note: StickyNote,
  ai: Sparkles,
  frame: Clapperboard,
  blank: PanelsTopLeft,
};

export function BoardSizeFields({
  size,
  video,
  onChange,
}: {
  size: CardSize;
  video?: boolean;
  onChange: (size: CardSize) => void;
}) {
  const [width, setWidth] = useState(String(Math.round(size.width)));
  const [height, setHeight] = useState(String(Math.round(size.height)));
  useEffect(() => setWidth(String(Math.round(size.width))), [size.width]);
  useEffect(() => setHeight(String(Math.round(size.height))), [size.height]);
  function commit(axis: "width" | "height", value: string) {
    const number = Number(value);
    const min = axis === "width" ? (video ? 320 : 160) : video ? 160 : 80;
    const next =
      value.trim() && Number.isFinite(number)
        ? Math.min(2400, Math.max(min, number))
        : size[axis];
    onChange({ ...size, [axis]: next });
    (axis === "width" ? setWidth : setHeight)(String(Math.round(next)));
  }
  return (
    <div className="wb-size-fields">
      <label>
        {m.wb_width()}
        <div>
          <input
            type="number"
            min={video ? 320 : 160}
            max={2400}
            value={width}
            onChange={(e) => setWidth(e.target.value)}
            onBlur={() => commit("width", width)}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          />
          <span>px</span>
        </div>
      </label>
      <label>
        {m.wb_height()}
        <div>
          <input
            type="number"
            min={video ? 160 : 80}
            max={2400}
            value={height}
            onChange={(e) => setHeight(e.target.value)}
            onBlur={() => commit("height", height)}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          />
          <span>px</span>
        </div>
      </label>
    </div>
  );
}

interface BoardLibraryProps {
  tab: LibraryTab;
  setTab: (tab: LibraryTab) => void;
  close: () => void;
  selected?: StudyNode;
  targets: { id: string; label: string }[];
  detachBlock: (id: string, blockId: string) => void;
  transferBlock: (id: string, blockId: string, targetId: string) => void;
  insert: (template: TemplateId) => void;
  addBlock: (type: BlockType) => void;
  startDrag: (event: DragEvent, item: LibraryDrag) => void;
  endDrag: () => void;
  edit: (id: string, patch: Placement) => void;
  editBlock: (id: string, blockId: string, patch: Partial<BoardBlock>) => void;
}

export function BoardLibrary({
  tab,
  setTab,
  close,
  selected,
  insert,
  targets,
  detachBlock,
  transferBlock,
  addBlock,
  startDrag,
  endDrag,
  edit,
  editBlock,
}: BoardLibraryProps) {
  const reordering = useRef<string | null>(null);
  const composition =
    selected && selected.data.card.kind !== "video"
      ? compositionForCard(selected.data.card, selected.data.placement)
      : undefined;
  const size = selected
    ? {
        width: selected.width ?? (Number(selected.style?.width) || 320),
        height: selected.height ?? (Number(selected.style?.height) || 220),
      }
    : undefined;
  const change = (next: BoardComposition) =>
    selected && edit(selected.id, { composition: next });
  function move(index: number, offset: number) {
    if (!composition || !composition.blocks[index + offset]) return;
    change(
      reorderBlocks(
        composition,
        composition.blocks[index]!.id,
        composition.blocks[index + offset]!.id,
      ),
    );
  }
  return (
    <aside
      className="wb-library-panel"
      aria-label={tab === "library" ? m.wb_component_library() : m.wb_compose()}
    >
      <header className="wb-library-head">
        <div>
          <PanelsTopLeft size={18} />
          <h2>{m.wb_component_library()}</h2>
        </div>
        <button
          type="button"
          className="wb-icon"
          onClick={close}
          aria-label={m.wb_close_panel()}
        >
          <X size={17} />
        </button>
      </header>
      <nav className="wb-library-tabs" aria-label={m.wb_component_library()}>
        <button
          type="button"
          aria-pressed={tab === "library"}
          onClick={() => setTab("library")}
        >
          {m.wb_templates()} & {m.wb_blocks()}
        </button>
        <button
          type="button"
          aria-pressed={tab === "compose"}
          onClick={() => setTab("compose")}
        >
          {m.wb_compose()}
        </button>
      </nav>
      <div className="wb-library-scroll nowheel">
        {tab === "library" ? (
          <>
            <p className="wb-panel-hint">{m.wb_library_hint()}</p>
            <h3 className="wb-section-title">
              {m.wb_templates()}
              <span>{templateIds.length}</span>
            </h3>
            <div className="wb-template-grid">
              {templateIds.map((template) => {
                const Icon = templateIcons[template];
                const preset = createComposition(template, "preview");
                return (
                  <button
                    key={template}
                    type="button"
                    className={`wb-template-item wb-template-${template}`}
                    draggable
                    onDragStart={(event) =>
                      startDrag(event, { type: "template", template })
                    }
                    onDragEnd={endDrag}
                    onClick={() => insert(template)}
                    aria-label={m.wb_insert_template({
                      name: templateLabel(template),
                    })}
                  >
                    <div className={`wb-template-art wb-tone-${preset.tone}`}>
                      <Icon size={22} />
                      <div>
                        <i />
                        <i />
                        <i />
                      </div>
                    </div>
                    <strong>{templateLabel(template)}</strong>
                    <small>
                      {preset.blocks.length
                        ? preset.blocks
                            .map((block) => blockLabel(block.type))
                            .join(" · ")
                        : m.wb_empty_card()}
                    </small>
                  </button>
                );
              })}
            </div>
            <h3 className="wb-section-title">
              {m.wb_blocks()}
              <span>{blockTypes.length}</span>
            </h3>
            <div className="wb-block-grid">
              {blockTypes.map((type) => {
                const Icon = blockIcons[type];
                return (
                  <button
                    key={type}
                    type="button"
                    draggable
                    className="wb-block-item"
                    onDragStart={(event) =>
                      startDrag(event, { type: "block", block: type })
                    }
                    onDragEnd={endDrag}
                    onClick={() => addBlock(type)}
                    aria-label={m.wb_insert_block({ name: blockLabel(type) })}
                  >
                    <Icon size={17} />
                    <span>{blockLabel(type)}</span>
                    <Plus size={13} />
                  </button>
                );
              })}
            </div>
          </>
        ) : !selected ? (
          <div className="wb-panel-empty">
            <PanelsTopLeft size={32} />
            <p>{m.wb_choose_card()}</p>
          </div>
        ) : (
          <>
            {composition ? (
              <>
                <label className="wb-field">
                  {m.wb_card_name()}
                  <input
                    value={composition.label}
                    placeholder={m.wb_composite_card()}
                    onChange={(event) =>
                      change({ ...composition, label: event.target.value })
                    }
                  />
                </label>
                <label className="wb-field">
                  {m.wb_layout()}
                  <select
                    aria-label={m.wb_layout()}
                    value={composition.layout}
                    onChange={(event) =>
                      change({
                        ...composition,
                        layout: event.target.value as CardLayout,
                      })
                    }
                  >
                    <option value="stack">{m.wb_layout_stack()}</option>
                    <option value="columns">{m.wb_layout_columns()}</option>
                    <option value="media">{m.wb_layout_media()}</option>
                  </select>
                </label>
                <fieldset className="wb-tone-picker">
                  <legend>{m.wb_tone()}</legend>
                  {(["paper", "warm", "blue", "clear"] as CardTone[]).map(
                    (tone) => {
                      const labels = {
                        paper: m.wb_tone_paper,
                        warm: m.wb_tone_warm,
                        blue: m.wb_tone_blue,
                        clear: m.wb_tone_clear,
                      };
                      return (
                        <button
                          type="button"
                          key={tone}
                          className={`wb-tone-choice wb-tone-${tone}`}
                          aria-label={labels[tone]()}
                          aria-pressed={composition.tone === tone}
                          title={labels[tone]()}
                          onClick={() => change({ ...composition, tone })}
                        />
                      );
                    },
                  )}
                </fieldset>
              </>
            ) : (
              <p className="wb-panel-hint wb-independent-notice">
                {m.wb_video_independent()}
              </p>
            )}
            {size && (
              <BoardSizeFields
                size={size}
                video={selected.data.card.kind === "video"}
                onChange={(size) => edit(selected.id, { size })}
              />
            )}
            <p className="wb-panel-hint wb-resize-help">{m.wb_resize_hint()}</p>
            {composition && (
              <>
                <h3 className="wb-section-title">
                  {m.wb_blocks()}
                  <span>{composition.blocks.length}</span>
                </h3>
                <p className="wb-panel-hint">{m.wb_composer_hint()}</p>
                <div className="wb-composer-blocks">
                  {composition.blocks.map((block, index) => {
                    const Icon = blockIcons[block.type];
                    return (
                      <details
                        key={block.id}
                        className="wb-composer-block"
                        data-composer-block={block.id}
                        onDragOver={(event) => {
                          if (reordering.current) event.preventDefault();
                        }}
                        onDrop={(event) => {
                          const from = reordering.current;
                          if (
                            !from ||
                            event.dataTransfer.getData(
                              "application/x-lateron-block-order",
                            ) !== from
                          )
                            return;
                          event.preventDefault();
                          event.stopPropagation();
                          reordering.current = null;
                          change(reorderBlocks(composition, from, block.id));
                        }}
                      >
                        <summary
                          draggable
                          onDragStart={(event) => {
                            reordering.current = block.id;
                            event.dataTransfer.setData(
                              "application/x-lateron-block-order",
                              block.id,
                            );
                            event.dataTransfer.effectAllowed = "move";
                          }}
                          onDragEnd={() => {
                            reordering.current = null;
                          }}
                        >
                          <GripVertical size={13} />
                          <Icon size={15} />
                          <span>{blockLabel(block.type)}</span>
                          <div className="wb-block-order-actions">
                            <button
                              type="button"
                              className="wb-icon"
                              disabled={index === 0}
                              aria-label={m.wb_move_up()}
                              onClick={(event) => {
                                event.preventDefault();
                                move(index, -1);
                              }}
                            >
                              <ArrowUp size={13} />
                            </button>
                            <button
                              type="button"
                              className="wb-icon"
                              disabled={index === composition.blocks.length - 1}
                              aria-label={m.wb_move_down()}
                              onClick={(event) => {
                                event.preventDefault();
                                move(index, 1);
                              }}
                            >
                              <ArrowDown size={13} />
                            </button>
                            <button
                              type="button"
                              className="wb-icon"
                              aria-label={m.wb_detach_block()}
                              title={m.wb_detach_block()}
                              onClick={(event) => {
                                event.preventDefault();
                                detachBlock(selected.id, block.id);
                              }}
                            >
                              <ArrowUpRight size={14} />
                            </button>
                            <button
                              type="button"
                              className="wb-icon"
                              aria-label={m.wb_remove_block()}
                              onClick={(event) => {
                                event.preventDefault();
                                change({
                                  ...composition,
                                  blocks: composition.blocks.filter(
                                    (item) => item.id !== block.id,
                                  ),
                                });
                              }}
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </summary>
                        <div className="wb-block-fields">
                          {block.type !== "divider" && (
                            <label className="wb-field">
                              {m.wb_block_content()}
                              <textarea
                                rows={3}
                                value={block.text}
                                onChange={(event) =>
                                  editBlock(selected.id, block.id, {
                                    text: event.target.value,
                                  })
                                }
                                aria-label={`${blockLabel(block.type)} ${m.wb_block_content()}`}
                              />
                            </label>
                          )}
                          {(block.type === "vocabulary" ||
                            block.type === "ai") && (
                            <label className="wb-field">
                              {m.wb_block_detail()}
                              <textarea
                                rows={3}
                                value={block.detail ?? ""}
                                onChange={(event) =>
                                  editBlock(selected.id, block.id, {
                                    detail: event.target.value,
                                  })
                                }
                              />
                            </label>
                          )}
                          {(block.type === "image" ||
                            block.type === "source") && (
                            <label className="wb-field">
                              {block.type === "image"
                                ? m.wb_image_url()
                                : m.wb_source_url()}
                              <input
                                type="url"
                                value={block.url ?? ""}
                                placeholder="https://…"
                                onChange={(event) =>
                                  editBlock(selected.id, block.id, {
                                    url: event.target.value,
                                  })
                                }
                              />
                            </label>
                          )}
                          {block.type === "source" && (
                            <label className="wb-field">
                              {m.wb_time_seconds()}
                              <input
                                type="number"
                                min={0}
                                step={0.1}
                                value={
                                  block.startMs === undefined
                                    ? ""
                                    : block.startMs / 1000
                                }
                                onChange={(event) =>
                                  editBlock(selected.id, block.id, {
                                    startMs:
                                      event.target.value === ""
                                        ? undefined
                                        : Math.round(
                                            Math.max(
                                              0,
                                              Number(event.target.value),
                                            ) * 1000,
                                          ),
                                  })
                                }
                              />
                            </label>
                          )}
                          {["heading", "text", "quote", "note"].includes(
                            block.type,
                          ) && (
                            <>
                              <label className="wb-field">
                                {m.wb_text_style()}
                                <select
                                  aria-label={m.wb_text_style()}
                                  value={block.style || "plain"}
                                  onChange={(event) =>
                                    editBlock(selected.id, block.id, {
                                      style: event.target
                                        .value as BoardBlock["style"],
                                    })
                                  }
                                >
                                  <option value="plain">
                                    {m.wb_style_plain()}
                                  </option>
                                  <option value="serif">
                                    {m.wb_style_serif()}
                                  </option>
                                  <option value="hand">
                                    {m.wb_style_hand()}
                                  </option>
                                </select>
                              </label>
                              <label className="wb-checkbox">
                                <input
                                  type="checkbox"
                                  checked={!!block.emphasis}
                                  onChange={(event) =>
                                    editBlock(selected.id, block.id, {
                                      emphasis: event.target.checked,
                                    })
                                  }
                                />
                                {m.wb_emphasis()}
                              </label>
                            </>
                          )}
                          <label className="wb-field wb-transfer-field">
                            {m.wb_move_block_to()}
                            <select
                              aria-label={m.wb_move_block_to()}
                              value=""
                              disabled={!targets.length}
                              onChange={(event) => {
                                if (event.target.value)
                                  transferBlock(
                                    selected.id,
                                    block.id,
                                    event.target.value,
                                  );
                              }}
                            >
                              <option value="">{m.wb_choose_target()}</option>
                              {targets.map((target) => (
                                <option key={target.id} value={target.id}>
                                  {target.label}
                                </option>
                              ))}
                            </select>
                          </label>
                          <p className="wb-panel-hint">
                            {m.wb_transfer_hint()}
                          </p>
                        </div>
                      </details>
                    );
                  })}
                </div>
                {!composition.blocks.length && (
                  <p className="wb-panel-hint">{m.wb_empty_blocks()}</p>
                )}
                <button
                  type="button"
                  className="wb-add-block-button"
                  onClick={() => setTab("library")}
                >
                  <Plus size={16} />
                  {m.wb_add_block()}
                </button>
              </>
            )}
          </>
        )}
      </div>
    </aside>
  );
}
