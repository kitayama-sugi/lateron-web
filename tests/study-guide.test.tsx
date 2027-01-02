import { expect, it } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import * as m from "../src/paraglide/messages.js";
import { StudySummary } from "../src/features/library/reader/StudySummary";
import type { LibraryArticle } from "../src/features/library/types";

const article: LibraryArticle = {
  entry: {
    id: "video",
    canonicalUrl: "https://www.youtube.com/watch?v=abcDEF12345",
    title: "A video",
    kind: "video",
    author: "",
    summary: "A saved AI summary.",
    savedAtSeconds: 1,
    updatedAtSeconds: 1,
    isRead: true,
    isStarred: false,
    isArchived: false,
  },
  content: { bodyKey: "body", resultJson: "{}" },
  markdown: "Original body",
  metadata: {},
  marks: [],
};

function summary(text = article.entry.summary) {
  return renderToStaticMarkup(
    <StudySummary
      article={{ ...article, entry: { ...article.entry, summary: text } }}
    />,
  );
}

it("displays only the saved AI summary in the original reader-summary style", () => {
  expect(summary()).toBe('<p class="reader-summary">A saved AI summary.</p>');
});

it("does not add an AI example, generation actions or expand/collapse controls", () => {
  const html = summary(m.preview_lesson_summary());
  expect(html).toBe(
    `<p class="reader-summary">${m.preview_lesson_summary()}</p>`,
  );
  expect(html).not.toContain("<button");
  expect(html).not.toContain("hidden=");
  expect(html).not.toContain("aria-expanded");
  expect(html).not.toContain("study-summary");
  expect(html).not.toContain("study-guide");
});

it.each(["", " \n\t "])(
  "does not substitute an example for an empty saved summary (%j)",
  (text) => {
    expect(summary(text)).toBe("");
  },
);

it("keeps the complete saved summary without truncating it to the first paragraph", () => {
  const text = "First paragraph.\n\nSecond paragraph with 0:08.";
  expect(summary(text)).toBe(`<p class="reader-summary">${text}</p>`);
});

it("renders saved summary text safely without interpreting it as HTML", () => {
  expect(summary("<b>Saved</b> & unchanged")).toBe(
    '<p class="reader-summary">&lt;b&gt;Saved&lt;/b&gt; &amp; unchanged</p>',
  );
});

it("does not change the saved article data", () => {
  renderToStaticMarkup(<StudySummary article={article} />);
  expect(article.entry.summary).toBe("A saved AI summary.");
  expect(article.markdown).toBe("Original body");
});
