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
  const article: LibraryArticle = {
    entry: {
      id: "saved",
      canonicalUrl: sourceUrl,
      title: "A saved item",
      author: "",
      summary: "",
      kind,
      savedAtSeconds: 1,
      updatedAtSeconds: 1,
      isRead: true,
      isStarred: false,
      isArchived: false,
    },
    content: { bodyKey: "body", resultJson: "{}" },
    markdown: "",
    metadata,
    marks: [],
  };
  const client = new QueryClient();
  const stream = await renderToReadableStream(
    <QueryClientProvider client={client}>
      <LibraryReader
        article={article}
        body={{
          markdown: "",
          isReady: true,
          isLoading: false,
          isFetching: false,
          error: null,
          retry() {},
        }}
        onBack={() => {}}
        onOpenWhiteboard={() => {}}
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
    expect(html).toContain('class="study-workspace"');
    expect(html).toContain('class="study-transcript"');
    expect(html).toContain('class="study-notebook"');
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
  ] as const) {
    const html = await layout(url, kind, metadata);
    expect(html).toContain('class="reader-article"');
    expect(html).not.toContain('class="study-workspace"');
  }
});
