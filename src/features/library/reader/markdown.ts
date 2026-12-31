import DOMPurify from "dompurify";
import { marked, type Token } from "marked";
import { isDirectVideoUrl, isReaderVideoAnimation, normalizeMediaUrl, type ReaderMediaIndex } from "./media";

export interface ReaderBlockMedia {
  url: string;
  alt?: string;
  poster?: string;
  caption?: string;
  sourceUrls?: string[];
  kindHint?: "image" | "video";
}

export interface ReaderInlineImage {
  url: string;
  alt?: string;
  title?: string;
}

export interface ReaderMarkdownBlock {
  html: string;
  text: string;
  heading?: { level: number; title: string };
  media?: ReaderBlockMedia;
  inlineUrls: string[];
  inlineImages: ReaderInlineImage[];
}

interface TokenWithChildren {
  type: string;
  tokens?: Token[];
  items?: Token[];
  header?: Token[];
  rows?: Token[][];
  text?: string;
  href?: string;
  title?: string | null;
  depth?: number;
}

function readableToken(token: Token): string {
  if (["image", "def", "hr", "checkbox"].includes(token.type)) return "";
  if (["br", "space"].includes(token.type)) return "\n";
  if (token.type === "table") {
    const table = token as unknown as { header: Token[]; rows: Token[][] };
    const cells = [table.header, ...table.rows];
    return cells.map((cell) => cell.map(readableToken).join("")).join("\n");
  }
  const withTokens = token as Token & { tokens?: Token[]; text?: string };
  const text = withTokens.tokens
    ? (withTokens.tokens as Token[]).map(readableToken).join("")
    : (withTokens.text ?? "");
  return /^(paragraph|heading|list_item|code|blockquote)$/.test(token.type)
    ? `${text}\n`
    : text;
}

function decodeHtmlAttr(value: string): string {
  return value
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .trim();
}

function extractHtmlAttr(tag: string, name: string): string | undefined {
  const re = new RegExp(
    `\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'=<>` + "`" + `]+))`,
    "i",
  );
  const match = tag.match(re);
  const raw = match?.[1] ?? match?.[2] ?? match?.[3];
  return raw ? decodeHtmlAttr(raw) : undefined;
}

function extractHtmlMediaUrls(
  html: string,
  baseUrl: string | undefined,
  out: Set<string>,
  images: ReaderInlineImage[],
) {
  const tagRe = /<(?:img|video|source)\b[^>]*>/gi;
  for (const match of html.matchAll(tagRe)) {
    const tag = match[0];
    const isImg = /^<img\b/i.test(tag);
    for (const attr of ["src", "poster"]) {
      const raw = extractHtmlAttr(tag, attr);
      const normalized = normalizeMediaUrl(raw, baseUrl);
      if (normalized) {
        out.add(normalized);
        if (isImg && attr === "src" && !isDirectVideoUrl(normalized)) {
          images.push({
            url: normalized,
            alt: extractHtmlAttr(tag, "alt"),
            title: extractHtmlAttr(tag, "title"),
          });
        }
      }
    }
  }
}

function collectTokenMediaUrls(
  token: Token,
  baseUrl: string | undefined,
  out: Set<string>,
  images: ReaderInlineImage[],
) {
  const current = token as unknown as TokenWithChildren;
  if (current.type === "image" && current.href) {
    const normalized = normalizeMediaUrl(current.href, baseUrl);
    if (normalized) {
      out.add(normalized);
      if (!isDirectVideoUrl(normalized)) {
        images.push({
          url: normalized,
          alt: current.text?.trim() || undefined,
          title: current.title?.trim() || undefined,
        });
      }
    }
  }
  if (current.type === "link" && current.href) {
    const normalized = normalizeMediaUrl(current.href, baseUrl);
    if (normalized && isDirectVideoUrl(normalized)) {
      out.add(normalized);
    }
  }
  if (current.type === "html" && current.text) {
    extractHtmlMediaUrls(current.text, baseUrl, out, images);
  }
  if (Array.isArray(current.tokens)) {
    for (const child of current.tokens) {
      collectTokenMediaUrls(child, baseUrl, out, images);
    }
  }
  if (Array.isArray(current.items)) {
    for (const item of current.items) {
      collectTokenMediaUrls(item, baseUrl, out, images);
    }
  }
  if (Array.isArray(current.header)) {
    for (const cell of current.header) {
      collectTokenMediaUrls(cell, baseUrl, out, images);
    }
  }
  if (Array.isArray(current.rows)) {
    for (const row of current.rows) {
      for (const cell of row) {
        collectTokenMediaUrls(cell, baseUrl, out, images);
      }
    }
  }
}

function parseStandaloneVideoHtml(
  rawHtml: string,
  baseUrl: string | undefined,
): ReaderBlockMedia | undefined {
  const trimmed = rawHtml.trim();
  if (!trimmed) return undefined;

  let inner = trimmed;
  let caption: string | undefined;
  const figureMatch = trimmed.match(/^<figure\b[^>]*>([\s\S]*?)<\/figure>$/i);
  if (figureMatch?.[1]) {
    inner = figureMatch[1].trim();
    const captionMatch = inner.match(
      /<figcaption\b[^>]*>([\s\S]*?)<\/figcaption>/i,
    );
    if (captionMatch?.[1]) {
      const plain = captionMatch[1].replace(/<[^>]+>/g, "").trim();
      if (plain) caption = plain;
      inner = inner.replace(captionMatch[0], "").trim();
    }
  }

  const videoMatch = inner.match(/^<video\b([^>]*)>([\s\S]*?)<\/video>$/i);
  if (!videoMatch) return undefined;

  const openTag = `<video${videoMatch[1]}>`;
  const body = videoMatch[2] ?? "";
  const poster = normalizeMediaUrl(extractHtmlAttr(openTag, "poster"), baseUrl);
  const title = extractHtmlAttr(openTag, "title");

  const urls: string[] = [];
  const seen = new Set<string>();
  const addUrl = (raw?: string) => {
    const normalized = normalizeMediaUrl(raw, baseUrl);
    if (!normalized || seen.has(normalized)) return;
    seen.add(normalized);
    urls.push(normalized);
  };

  addUrl(extractHtmlAttr(openTag, "src"));
  for (const sourceMatch of body.matchAll(/<source\b[^>]*>/gi)) {
    addUrl(extractHtmlAttr(sourceMatch[0], "src"));
  }
  if (urls.length === 0) return undefined;

  return {
    url: urls[0]!,
    sourceUrls: urls,
    poster,
    caption: caption ?? title,
    kindHint: "video",
  };
}

function nonEmptyInlineTokens(tokens: readonly Token[] | undefined): Token[] {
  if (!tokens) return [];
  return tokens.filter((item) => {
    if (item.type === "space" || item.type === "br") return false;
    if (item.type === "text") {
      const text = (item as { text?: string }).text ?? "";
      return text.trim().length > 0;
    }
    return true;
  });
}

function extractStandaloneBlockMedia(
  token: Token,
  baseUrl: string | undefined,
): ReaderBlockMedia | undefined {
  if (token.type === "html") {
    const text = (token as { text?: string }).text ?? "";
    return parseStandaloneVideoHtml(text, baseUrl);
  }

  if (token.type !== "paragraph") return undefined;
  const inline = nonEmptyInlineTokens(
    (token as { tokens?: Token[] }).tokens,
  );
  if (inline.length !== 1) return undefined;

  const only = inline[0] as unknown as TokenWithChildren;
  if (only.type === "image" && only.href) {
    const url = normalizeMediaUrl(only.href, baseUrl);
    if (!url) return undefined;
    const alt = only.text?.trim() || undefined;
    const caption = only.title?.trim() || undefined;
    return {
      url,
      alt,
      caption,
      kindHint: isDirectVideoUrl(url) ? "video" : "image",
    };
  }

  if (only.type === "link" && only.href) {
    const linkUrl = normalizeMediaUrl(only.href, baseUrl);
    if (!linkUrl) return undefined;
    const children = nonEmptyInlineTokens(only.tokens);
    if (children.length === 1 && children[0]?.type === "image") {
      const img = children[0] as unknown as TokenWithChildren;
      const imgUrl = normalizeMediaUrl(img.href, baseUrl);
      if (isDirectVideoUrl(linkUrl)) {
        return {
          url: linkUrl,
          poster: imgUrl,
          alt: img.text?.trim() || undefined,
          caption: only.title?.trim() || img.title?.trim() || undefined,
          kindHint: "video",
        };
      }
      if (imgUrl) {
        return {
          url: imgUrl,
          alt: img.text?.trim() || undefined,
          caption: img.title?.trim() || only.title?.trim() || undefined,
          kindHint: isDirectVideoUrl(imgUrl) ? "video" : "image",
        };
      }
    }

    const linkText = (only.text ?? "").trim();
    const isBareAutolink =
      !linkText ||
      linkText === only.href.trim() ||
      normalizeMediaUrl(linkText, baseUrl) === linkUrl;
    if (isBareAutolink && isDirectVideoUrl(linkUrl)) {
      return {
        url: linkUrl,
        caption: only.title?.trim() || undefined,
        kindHint: "video",
      };
    }
  }

  return undefined;
}

export function collectInlineMediaUrls(
  blocks: readonly { inlineUrls?: readonly string[] }[],
): Set<string> {
  const urls = new Set<string>();
  for (const block of blocks) {
    if (!block.inlineUrls) continue;
    for (const url of block.inlineUrls) {
      urls.add(url);
    }
  }
  return urls;
}

function snapshotBlocks(html: string, baseUrl: string): ReaderMarkdownBlock[] {
  const fragment = DOMPurify.sanitize(html, {
    RETURN_DOM_FRAGMENT: true,
    FORBID_TAGS: ["style", "form", "input", "button", "svg", "iframe"],
    FORBID_ATTR: ["style", "class"],
  });
  const blocks: ReaderMarkdownBlock[] = [];
  function append(node: Node) {
    if (node.nodeType === Node.TEXT_NODE && !node.textContent?.trim()) return;
    if (node instanceof Element && !node.id && /^(DIV|SECTION)$/.test(node.tagName) &&
        node.children.length && Array.from(node.children).every(child => /^(DIV|SECTION|P|H[1-6]|UL|OL|PRE|TABLE|FIGURE|BLOCKQUOTE|HR)$/.test(child.tagName)) &&
        !Array.from(node.childNodes).some(child => child.nodeType === Node.TEXT_NODE && child.textContent?.trim())) {
      node.childNodes.forEach(append);
      return;
    }
    const wrapper = document.createElement("div");
    wrapper.appendChild(node.cloneNode(true));
    const inlineUrls = new Set<string>();
    const inlineImages: ReaderInlineImage[] = [];
    extractHtmlMediaUrls(wrapper.innerHTML, baseUrl, inlineUrls, inlineImages);
    const text = wrapper.textContent || "";
    const heading = node instanceof Element && /^H[1-6]$/.test(node.tagName)
      ? { level: Number(node.tagName.slice(1)), title: text } : undefined;
    blocks.push({ html: wrapper.innerHTML, text, heading, inlineUrls: [...inlineUrls], inlineImages });
  }
  fragment?.childNodes.forEach(append);
  return blocks;
}

export function prepareReaderMedia(markdown: string, index: ReaderMediaIndex, entryKind?: string, contentHtml?: string) {
  const blocks = contentHtml && typeof DOMPurify.sanitize === "function"
    ? snapshotBlocks(contentHtml, index.canonicalUrl) : tokenBlocks(markdown, index.canonicalUrl);
  const inlineMediaUrls = collectInlineMediaUrls(blocks);
  const posters = new Set<string>();
  function addPoster(url?: string) {
    if (url) posters.add(url);
  }
  for (const block of blocks) {
    if (index.officialPlayback && /<(?:video|audio|source)\b/i.test(block.html)) {
      block.html = DOMPurify.sanitize(block.html, { FORBID_TAGS: ["video", "audio", "source", "track"] });
    }
    const { media } = block;
    if (!media) continue;
    const matched = index.resourceFor(media.url) ??
      media.sourceUrls?.map(url => index.resourceFor(url)).find(Boolean);
    const videoResource = matched && (matched.kind === "video" || isReaderVideoAnimation(matched));
    if (videoResource) {
      addPoster(media.poster ?? index.resolvePosterUrl(matched));
    } else if (!matched && media.kindHint === "video") {
      addPoster(media.poster ?? index.coverUrl);
    }
    if (index.officialPlayback && (media.kindHint === "video" || videoResource || matched?.kind === "livePhoto")) {
      // Keep the block slot so annotations following a legacy player retain their anchors.
      block.html = "";
      block.text = "";
      block.media = undefined;
      block.inlineImages = [];
    }
  }
  for (const resource of index.trailingMedia(inlineMediaUrls)) {
    if (resource.kind === "video" || isReaderVideoAnimation(resource)) {
      addPoster(index.resolvePosterUrl(resource));
    }
  }
  if (index.playlist || entryKind?.toLowerCase() === "video" || index.articleKind?.toLowerCase() === "video") {
    addPoster(index.coverUrl);
  }
  if (!posters.size) return { blocks, inlineMediaUrls };

  // The player already represents these image attachments in the media list.
  for (const resource of index.resources) {
    const primary = resource.variants[0];
    if (resource.kind === "image" && primary && posters.has(primary.url)) {
      inlineMediaUrls.add(primary.url);
    }
  }
  const visibleBlocks = blocks.map(block => {
    const image = block.media?.kindHint === "image" ? block.media.url
      : /^\s*(?:<p>\s*)?<img\b[^>]*>\s*(?:<\/p>)?\s*$/i.test(block.html) ? block.inlineImages[0]?.url : undefined;
    if (!image || !posters.has(image)) return block;
    const matched = index.resourceFor(image);
    if (matched && matched.kind !== "image") return block;
    // Keep a block slot so existing selections and highlights retain their indices.
    return { ...block, html: "", text: "", media: undefined, inlineImages: [] };
  });
  return { blocks: visibleBlocks, inlineMediaUrls };
}

export function tokenBlocks(
  markdown: string,
  baseUrl?: string,
): ReaderMarkdownBlock[] {
  const tokens = marked.lexer(markdown);
  return tokens.map((token) => {
    const inlineUrlSet = new Set<string>();
    const inlineImages: ReaderInlineImage[] = [];
    collectTokenMediaUrls(token, baseUrl, inlineUrlSet, inlineImages);
    const media = extractStandaloneBlockMedia(token, baseUrl);
    if (media) {
      inlineUrlSet.add(media.url);
      if (media.poster) inlineUrlSet.add(media.poster);
      for (const extra of media.sourceUrls ?? []) {
        inlineUrlSet.add(extra);
      }
    }
    const rawHtml = String(
      marked.parser(Object.assign([token], { links: tokens.links })),
    );
    return {
      html:
        typeof DOMPurify.sanitize === "function"
          ? DOMPurify.sanitize(rawHtml)
          : "",
      text: readableToken(token).replace(/\s+/g, " "),
      heading:
        token.type === "heading"
          ? { level: token.depth, title: token.text }
          : undefined,
      media,
      inlineUrls: [...inlineUrlSet],
      inlineImages,
    };
  });
}
