import { ImageIcon, ExternalLink, Play, Volume2 } from "lucide-react";
import { useEffect, useState } from "react";
import * as m from "../../../paraglide/messages.js";
import { BoardList } from "./BoardList";
import { BoardQuestion } from "./BoardQuestion";
import { BoardNote } from "./BoardNote";
import type { BoardBlock } from "./blocks";
import type { Placement } from "./document";
import { clockTime, frameUrl, type StudyCard } from "./materials";

interface BlockProps {
  block: BoardBlock;
  card: StudyCard;
  placement: Placement;
  demo: boolean;
  sources: StudyCard[];
  choices: StudyCard[];
  canReplay: (card: StudyCard) => boolean;
  replay: (card: StudyCard) => void;
  connect: (source: string) => void;
  onChange: (patch: Partial<BoardBlock>) => void;
}

function BlockImage({ block }: { block: BoardBlock }) {
  const url = frameUrl(block.url);
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [url]);
  return url && !failed ? (
    <figure className="wb-block-image">
      <img
        src={url}
        alt={block.text}
        draggable={false}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
      />
      {block.text && <figcaption>{block.text}</figcaption>}
    </figure>
  ) : (
    <div className="wb-image-placeholder">
      <ImageIcon size={25} />
      <span>{failed ? m.wb_image_failed() : m.wb_image_hint()}</span>
    </div>
  );
}

function Vocabulary({ block, card }: Pick<BlockProps, "block" | "card">) {
  const canSpeak =
    typeof window !== "undefined" &&
    "speechSynthesis" in window &&
    "SpeechSynthesisUtterance" in window;
  function pronounce() {
    if (!canSpeak) return;
    const utterance = new SpeechSynthesisUtterance(block.text);
    utterance.lang =
      card.language ||
      (/[\u3400-\u9fff]/.test(block.text)
        ? "zh-CN"
        : /[ぁ-ヿ]/.test(block.text)
          ? "ja-JP"
          : /[가-힣]/.test(block.text)
            ? "ko-KR"
            : "en-US");
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
  }
  return (
    <div className="wb-vocabulary">
      <div>
        <strong lang={card.language}>{block.text}</strong>
        <button
          className="wb-icon nodrag"
          type="button"
          aria-label={m.wb_listen()}
          title={m.wb_listen()}
          onClick={pronounce}
          disabled={!canSpeak}
        >
          <Volume2 size={15} />
        </button>
      </div>
      {block.detail && <p>{block.detail}</p>}
    </div>
  );
}

function Source({
  block,
  card,
  canReplay,
  replay,
}: Pick<BlockProps, "block" | "card" | "canReplay" | "replay">) {
  const target = {
    ...card,
    startMs: block.startMs,
    sourceUrl: block.url || card.sourceUrl,
  };
  const url =
    block.url && /^(?:https?:\/\/|\/(?![\/\\]))/i.test(block.url)
      ? block.url
      : undefined;
  const label =
    block.text ||
    (url
      ? (() => {
          try {
            return new URL(url, window.location.origin).hostname;
          } catch {
            return m.wb_source_hint();
          }
        })()
      : m.wb_source_hint());
  return (
    <div className="wb-block-source">
      {block.startMs !== undefined &&
        (canReplay(target) ? (
          <button
            className="wb-source-time nodrag"
            type="button"
            title={m.wb_play_at({ time: clockTime(block.startMs) })}
            onClick={() => replay(target)}
          >
            <Play size={12} />
            {clockTime(block.startMs)}
          </button>
        ) : (
          <span className="wb-source-time">
            <Play size={12} />
            {clockTime(block.startMs)}
          </span>
        ))}
      {url ? (
        <a
          className="nodrag"
          href={url}
          target="_blank"
          rel="noopener noreferrer"
        >
          {label}
          <ExternalLink size={11} />
        </a>
      ) : (
        block.text && <span>{block.text}</span>
      )}
    </div>
  );
}

function AiBlock(props: BlockProps) {
  const { block, placement, onChange, demo, sources, choices, connect } = props;
  const [expanded, setExpanded] = useState(!block.detail);
  return (
    <div className="wb-ai-block">
      {!expanded && block.detail && (
        <div className="wb-ai-summary">{block.detail}</div>
      )}
      {expanded && (
        <BoardQuestion
          demo={demo}
          placement={{
            ...placement,
            note: block.text,
            answer: block.detail,
            example: block.example,
          }}
          sources={sources}
          choices={choices}
          onLink={connect}
          onEdit={(patch) =>
            onChange({
              ...(patch.note !== undefined ? { text: patch.note } : {}),
              ...(patch.answer !== undefined ? { detail: patch.answer } : {}),
              ...(patch.example !== undefined
                ? { example: patch.example }
                : {}),
            })
          }
        />
      )}
      {block.detail && (
        <button
          type="button"
          className="wb-refine nodrag"
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? m.wb_hide_ai_editor() : m.wb_refine_ai()}
          <span aria-hidden="true">↗</span>
        </button>
      )}
    </div>
  );
}

/** A single renderer is shared by every preset and every user-made composition. */
export function BoardBlockView(props: BlockProps) {
  const { block, onChange } = props;
  const className = `wb-block wb-block-${block.type} wb-font-${block.style || "plain"}${block.emphasis ? " wb-emphasis" : ""}`;
  let content;
  switch (block.type) {
    case "heading":
      content = <h2>{block.text}</h2>;
      break;
    case "text":
      content = (
        <p>{block.emphasis ? <mark>{block.text}</mark> : block.text}</p>
      );
      break;
    case "translation":
      content = <p>{block.text}</p>;
      break;
    case "quote":
      content = (
        <blockquote>
          <span className="wb-quote-mark" aria-hidden="true">
            “
          </span>
          <p>{block.text}</p>
        </blockquote>
      );
      break;
    case "image":
      content = <BlockImage block={block} />;
      break;
    case "vocabulary":
      content = <Vocabulary block={block} card={props.card} />;
      break;
    case "note":
      content = <BoardNote text={block.text} onChange={(text) => onChange({ text })} />;
      break;
    case "source":
      content = <Source {...props} />;
      break;
    case "list":
      content = (
        <BoardList text={block.text} onChange={(text) => onChange({ text })} />
      );
      break;
    case "tags":
      content = (
        <div className="wb-tags">
          {block.text
            .split(/[,，\n]/)
            .filter((tag) => tag.trim())
            .map((tag, i) => (
              <span key={i}>{tag.trim()}</span>
            ))}
        </div>
      );
      break;
    case "divider":
      content = <hr />;
      break;
    case "ai":
      content = <AiBlock {...props} />;
      break;
  }
  return (
    <div
      className={className}
      data-block-type={block.type}
      data-block-id={block.id}
    >
      {content}
    </div>
  );
}
