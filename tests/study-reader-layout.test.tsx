import { expect, it } from "bun:test";
import { renderToReadableStream } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { LibraryReader } from "../src/features/library/reader";
import type { LibraryArticle } from "../src/features/library/types";

async function layout(
  sourceUrl: string,
  kind: string,
  metadata: Record<string, unknown>,
) {
  const markdown =
    "## Saved article\n\nThe complete saved article body stays in the reader.";
  const article: LibraryArticle = {
    entry: {
      id: "saved",
      canonicalUrl: sourceUrl,
      title: "A saved item",
      author: "Saved author",
      summary: "Saved introduction.",
      kind,
      savedAtSeconds: 1,
      updatedAtSeconds: 1,
      isRead: true,
      isStarred: false,
      isArchived: false,
    },
    content: { bodyKey: "body", resultJson: "{}" },
    markdown,
    metadata,
    marks: [],
  };
  const client = new QueryClient();
  const stream = await renderToReadableStream(
    <QueryClientProvider client={client}>
      <LibraryReader
        article={article}
        body={{
          markdown,
          isReady: true,
          isLoading: false,
          isFetching: false,
          error: null,
          retry() {},
        }}
        onBack={() => {}}
      />
    </QueryClientProvider>,
  );
  await stream.allReady;
  try {
    return await new Response(stream).text();
  } finally {
    client.clear();
  }
}

function savedVideo(platform: string, sourceUrl: string) {
  return {
    type: "video",
    platform,
    sourceUrl,
    video: { version: 1, sourceUrl, platform, identity: {}, chapters: [] },
  };
}

it.each([
  ["youtube", "https://www.youtube.com/watch?v=abcDEF12345"],
  ["bilibili", "https://www.bilibili.com/video/BV17x411w7KC?p=2"],
  ["bilibili", "https://www.bilibili.com/bangumi/play/ss123"],
])(
  "opens a validated %s video in the study layout even without captions",
  async (platform, url) => {
    const html = await layout(url, "video", savedVideo(platform, url));
    expect(html).toContain('class="study-workspace study-document"');
    expect(html).toContain('class="study-page"');
    expect(html).toContain('class="study-player-box"');
    expect(html).toContain('class="study-transcript"');
    expect(html).not.toContain('class="study-transcript-section"');
    expect(html).not.toContain('class="study-filters"');
    expect(
      html.indexOf('class="reader-article-header study-article-header"'),
    ).toBeLessThan(html.indexOf('class="study-player-box"'));
    expect(html).toContain('<p class="reader-summary">Saved introduction.</p>');
    expect(html.indexOf('class="reader-summary"')).toBeLessThan(
      html.indexOf('class="study-player-box"'),
    );
    expect(html.indexOf('class="study-player-box"')).toBeLessThan(
      html.indexOf('class="study-transcript"'),
    );
    expect(html).not.toContain('class="study-original-toggle"');
    expect(html).not.toContain('class="study-original-layer"');
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(html.match(/Saved introduction\./g)).toHaveLength(1);
    expect(html).toContain("Saved author");
    expect(html.match(/class="reader-summary\b/g)).toHaveLength(1);
    expect(
      html.match(
        /<header class="reader-article-header study-article-header">([\s\S]*?)<\/header>/,
      )?.[1],
    ).toContain('<p class="reader-summary">Saved introduction.</p>');
    expect(html).not.toContain('class="study-guide"');
    expect(html).not.toContain('class="study-summary-toggle"');
    expect(html).not.toContain('class="study-summary-provenance"');
    expect(html).not.toContain("AI 摘要示例");
    expect(html).not.toContain("Example AI summary");
    expect(html).toContain('class="reader-scroll study-extra-content"');
    expect(html).not.toContain("<details");
    expect(html).not.toContain('class="study-player-actions"');
    expect(html).not.toContain('class="study-byline"');
    expect(html).not.toContain("记时间点");
    // Bun SSR has no DOMPurify browser instance; text is verified in-browser.
    expect(html).toContain('class="reader-markdown"');
    expect(html).toContain('data-reader-block="2"');
  },
);

it("keeps both social video posts and non-video entries on a study platform centered", async () => {
  const yt = "https://www.youtube.com/watch?v=abcDEF12345";
  for (const [url, kind, metadata] of [
    [
      "https://www.facebook.com/reel/101",
      "video",
      {
        type: "video",
        platform: "facebook",
        media: [
          {
            kind: "video",
            resourceId: "0",
            url: "https://cdn.example.org/post.mp4",
          },
        ],
      },
    ],
    [
      "https://www.bilibili.com/read/cv101",
      "article",
      { platformId: "bilibili" },
    ],
    [yt, "article", savedVideo("youtube", yt)],
    ["https://social.example.org/post/1", "video", savedVideo("youtube", yt)],
    ["https://example.org/article", "article", {}],
  ] as const) {
    const html = await layout(url, kind, metadata);
    expect(html).toContain('class="reader-article"');
    expect(html).not.toContain('class="study-page"');
    expect(html).not.toContain('class="study-guide"');
    expect(html).not.toContain('class="study-summary-block"');
    expect(html).toContain('<p class="reader-summary">Saved introduction.</p>');
    expect(html.match(/class="reader-summary\b/g)).toHaveLength(1);
    expect(html.match(/Saved introduction\./g)).toHaveLength(1);
    expect(html).not.toContain('class="study-original-toggle"');
    expect(html).not.toContain('class="study-original-layer"');
    expect(html).toContain('class="reader-markdown"');
    expect(html).toContain('data-reader-block="2"');
  }
});
