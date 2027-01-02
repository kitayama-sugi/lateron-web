import * as m from "../../../paraglide/messages.js";
import type { LibraryArticle } from "../types";

export async function studyCompletion(
  prompt: string,
  material: string,
  signal: AbortSignal,
) {
  const { isAiConfigReady, readAiConfig } = await import("../ai/config");
  const config = readAiConfig();
  if (!isAiConfigReady(config))
    throw new Error(m.reader_ai_config_in_settings());
  const { streamAiCompletion } = await import("../ai/completion");
  signal.throwIfAborted();
  const { content } = await streamAiCompletion({
    config,
    signal,
    systemPrompt: [config.systemPrompt, prompt].filter(Boolean).join("\n"),
    messages: [{ role: "user", content: material }],
    onDelta: () => {},
  });
  signal.throwIfAborted();
  if (!content.trim()) throw new Error(m.study_empty_answer());
  return content.trim();
}

export function StudySummary({ article }: { article: LibraryArticle }) {
  return article.entry.summary.trim() ? (
    <p className="reader-summary">{article.entry.summary}</p>
  ) : null;
}
