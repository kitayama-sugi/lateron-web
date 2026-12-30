import { describe, expect, it } from "bun:test";
import type {
  LibraryArticle,
  LibrarySnapshot,
} from "../src/features/library/types";
import {
  articleHostname,
  buildLibraryIndex,
  computeMasonryColumnCount,
  descendantFolderIds,
  distributeMasonryColumns,
  domainToneIndex,
  estimateCardWeight,
  estimateReadingMinutes,
  estimateWordCount,
  filterArticles,
  isAvatarOrIconUrl,
  resolveArticleSite,
  resolveCardMedia,
  resolveCardPreview,
  sanitizeColor,
} from "../src/features/library/model";
import {
  applyLocalPreviewFlag,
  createLocalPreviewSnapshot,
} from "../src/features/library/localPreview";

function makeArticle(
  id: string,
  overrides: Partial<LibraryArticle["entry"]> = {},
  extra: Partial<Omit<LibraryArticle, "entry">> = {},
): LibraryArticle {
  return {
    entry: {
      id,
      canonicalUrl: `https://www.example.com/${id}`,
      title: `Article ${id}`,
      author: "",
      summary: "",
      kind: "article",
      savedAtSeconds: 1_700_000_000,
      updatedAtSeconds: 1_700_000_000,
      isRead: false,
      isStarred: false,
      isArchived: false,
      ...overrides,
    },
    content: extra.content ?? { bodyKey: `body-${id}`, resultJson: "{}" },
    markdown: extra.markdown ?? "Default body text for reading.",
    metadata: extra.metadata ?? {},
    marks: extra.marks ?? [],
    note: extra.note,
    position: extra.position,
  };
}

describe("library model helpers", () => {
  it("sanitizes hex and named colors while rejecting unsafe values", () => {
    expect(sanitizeColor("#3a7")).toBe("#3a7");
    expect(sanitizeColor(" #2554c7 ")).toBe("#2554c7");
    expect(sanitizeColor("blue")).toBe("#3b76d8");
    expect(sanitizeColor("GREEN")).toBe("#479361");
    expect(sanitizeColor("")).toBeUndefined();
    expect(sanitizeColor("red; background:url(x)")).toBeUndefined();
    expect(sanitizeColor("rgb(1,2,3)")).toBeUndefined();
  });

  it("extracts hostnames safely", () => {
    expect(articleHostname("https://www.lateron.app/articles/1")).toBe(
      "lateron.app",
    );
    expect(articleHostname("https://blog.example.org/post")).toBe(
      "blog.example.org",
    );
    expect(articleHostname("not-a-url")).toBe("");
  });

  it("estimates reading minutes for Latin, CJK, and mixed content", () => {
    expect(estimateReadingMinutes("")).toBe(1);
    expect(estimateReadingMinutes("word ".repeat(440))).toBe(2);
    expect(estimateReadingMinutes("阅读".repeat(570))).toBe(3);
  });

  it("produces deterministic tone indices within 0..5", () => {
    const first = domainToneIndex("lateron.app");
    expect(first).toBe(domainToneIndex("lateron.app"));
    expect(first).toBeGreaterThanOrEqual(0);
    expect(first).toBeLessThanOrEqual(5);
  });
});

describe("buildLibraryIndex", () => {
  it("computes counts, nested folder hierarchy, cycle safety, and deduplicated links", () => {
    const snapshot: LibrarySnapshot = {
      version: "1",
      articles: [
        makeArticle("a1", {
          isRead: false,
          isStarred: true,
          isArchived: false,
        }),
        makeArticle("a2", {
          isRead: true,
          isStarred: false,
          isArchived: false,
        }),
        makeArticle("a3", {
          isRead: false,
          isStarred: true,
          isArchived: true,
        }),
      ],
      folders: [
        { id: "f-root", name: "Reading", order: 1, color: "blue" },
        {
          id: "f-child",
          name: "Essays",
          parentId: "f-root",
          order: 2,
          color: "#479361",
        },
        // Deleted taxonomy rows are absent from the server snapshot.
        {
          id: "f-cycle-a",
          name: "Cycle A",
          parentId: "f-cycle-b",
          order: 3,
        },
        {
          id: "f-cycle-b",
          name: "Cycle B",
          parentId: "f-cycle-a",
          order: 4,
        },
      ],
      tags: [
        { id: "t-design", name: "Design", color: "purple" },
        { id: "t-systems", name: "Systems", color: "#d98236" },
      ],
      entryFolders: [
        { entryId: "a1", folderId: "f-root" },
        { entryId: "a1", folderId: "f-root" }, // duplicate should be deduped
        { entryId: "a2", folderId: "f-child" },
        { entryId: "a3", folderId: "f-deleted" },
        { entryId: "missing", folderId: "f-root" },
      ],
      entryTags: [
        { entryId: "a1", tagId: "t-systems" },
        { entryId: "a2", tagId: "t-systems" },
        { entryId: "a2", tagId: "t-design" },
        { entryId: "a1", tagId: "t-removed" },
      ],
    };

    const index = buildLibraryIndex(snapshot);

    expect(index.counts).toEqual({
      all: 3,
      unread: 1, // a3 is archived so not unread
      starred: 2,
      archived: 1,
    });

    expect(index.folders.map((f) => [f.id, f.depth, f.count])).toEqual([
      ["f-root", 0, 1],
      ["f-child", 1, 1],
      ["f-cycle-a", 0, 0],
      ["f-cycle-b", 1, 0],
    ]);
    expect(index.folderById.has("f-deleted")).toBe(false);
    expect(index.folderById.get("f-root")?.color).toBe("#3b76d8");

    expect(index.tags.map((t) => [t.id, t.count])).toEqual([
      ["t-systems", 2],
      ["t-design", 1],
    ]);
    expect(index.tagById.has("t-removed")).toBe(false);

    expect(index.articleFolders.get("a1")?.map((f) => f.id)).toEqual([
      "f-root",
    ]);
    expect(index.articleTags.get("a2")?.map((t) => t.id)).toEqual([
      "t-systems",
      "t-design",
    ]);
  });
});

describe("filterArticles", () => {
  const snapshot: LibrarySnapshot = {
    version: "1",
    articles: [
      makeArticle(
        "a1",
        {
          title: "Quiet Interfaces",
          author: "Ada",
          canonicalUrl: "https://craft.example.com/quiet",
          savedAtSeconds: 100,
          isRead: false,
          isStarred: true,
          isArchived: false,
        },
        {
          markdown: "Notes on typography and paper.",
          note: {
            entryId: "a1",
            body: "Remember margin rhythm",
            editedAtMicros: 110,
          },
        },
      ),
      makeArticle(
        "a2",
        {
          title: "Distributed Logs",
          author: "Lin",
          canonicalUrl: "https://systems.example.org/logs",
          savedAtSeconds: 300,
          isRead: true,
          isStarred: false,
          isArchived: false,
        },
        {
          marks: [
            {
              id: "m1",
              quote: "Append-only storage is durable",
              color: "blue",
              style: "background",
              hasHighlight: true,
              createdAtSeconds: 300,
              anchors: [],
            },
          ],
        },
      ),
      makeArticle("a3", {
        title: "Archived Essay",
        savedAtSeconds: 200,
        isRead: true,
        isStarred: false,
        isArchived: true,
      }),
    ],
    folders: [{ id: "f1", name: "Craft" }],
    tags: [{ id: "t1", name: "Typography" }],
    entryFolders: [{ entryId: "a1", folderId: "f1" }],
    entryTags: [{ entryId: "a1", tagId: "t1" }],
  };

  const index = buildLibraryIndex(snapshot);

  it("filters by status, folder, and tag", () => {
    expect(
      filterArticles(snapshot.articles, index, {
        filter: "unread",
        search: "",
        sort: "newest",
      }).map((a) => a.entry.id),
    ).toEqual(["a1"]);

    expect(
      filterArticles(snapshot.articles, index, {
        filter: "archived",
        search: "",
        sort: "newest",
      }).map((a) => a.entry.id),
    ).toEqual(["a3"]);

    expect(
      filterArticles(snapshot.articles, index, {
        filter: "all",
        folder: "f1",
        tag: "t1",
        search: "",
        sort: "newest",
      }).map((a) => a.entry.id),
    ).toEqual(["a1"]);
  });

  it("searches across notes, highlights, folders, tags, and sorts properly", () => {
    expect(
      filterArticles(snapshot.articles, index, {
        filter: "all",
        search: "margin rhythm",
        sort: "newest",
      }).map((a) => a.entry.id),
    ).toEqual(["a1"]);

    expect(
      filterArticles(snapshot.articles, index, {
        filter: "all",
        search: "durable",
        sort: "newest",
      }).map((a) => a.entry.id),
    ).toEqual(["a2"]);

    expect(
      filterArticles(snapshot.articles, index, {
        filter: "all",
        search: "typography",
        sort: "newest",
      }).map((a) => a.entry.id),
    ).toEqual(["a1"]);

    expect(
      filterArticles(snapshot.articles, index, {
        filter: "all",
        search: "",
        sort: "newest",
      }).map((a) => a.entry.id),
    ).toEqual(["a2", "a3", "a1"]);

    expect(
      filterArticles(snapshot.articles, index, {
        filter: "all",
        search: "",
        sort: "oldest",
      }).map((a) => a.entry.id),
    ).toEqual(["a1", "a3", "a2"]);

    expect(
      filterArticles(snapshot.articles, index, {
        filter: "all",
        search: "",
        sort: "title",
      }).map((a) => a.entry.id),
    ).toEqual(["a3", "a2", "a1"]);
  });
});

describe("descendantFolderIds", () => {
  it("collects self and nested descendants while guarding against cycles", () => {
    const folders = [
      { id: "root", name: "Root", depth: 0, count: 0, order: 0 },
      { id: "child", name: "Child", parentId: "root", depth: 1, count: 0, order: 1 },
      { id: "grand", name: "Grand", parentId: "child", depth: 2, count: 0, order: 2 },
      { id: "other", name: "Other", depth: 0, count: 0, order: 3 },
      { id: "cyc-a", name: "A", parentId: "cyc-b", depth: 0, count: 0, order: 4 },
      { id: "cyc-b", name: "B", parentId: "cyc-a", depth: 1, count: 0, order: 5 },
    ];

    expect([...descendantFolderIds(folders, "root")].sort()).toEqual([
      "child",
      "grand",
      "root",
    ]);
    expect([...descendantFolderIds(folders, "other")]).toEqual(["other"]);
    expect([...descendantFolderIds(folders, "cyc-a")].sort()).toEqual([
      "cyc-a",
      "cyc-b",
    ]);
  });
});

describe("word count & masonry distribution", () => {
  it("estimates word counts for CJK, Latin, and mixed markdown while stripping code blocks", () => {
    expect(estimateWordCount("")).toBe(0);
    expect(estimateWordCount("# Heading\n\nHello **world** from [Lateron](https://example.com)")).toBe(5);
    expect(estimateWordCount("这是一段中文测试文本")).toBe(10);
    expect(
      estimateWordCount("中文 and English ```const x = 1; const y = 2;```"),
    ).toBe(4);
  });

  it("weights cover cards heavier than short text-only cards and balances masonry columns", () => {
    const tall = makeArticle("tall", {
      title: "Visual Essay With Cover",
      coverUrl: "https://example.com/cover.jpg",
      summary: "A".repeat(180),
    });
    const compactA = makeArticle("compact-a", { title: "Short A", summary: "" });
    const compactB = makeArticle("compact-b", { title: "Short B", summary: "" });
    const compactC = makeArticle("compact-c", { title: "Short C", summary: "" });

    expect(estimateCardWeight(tall)).toBeGreaterThan(
      estimateCardWeight(compactA),
    );

    const cols = distributeMasonryColumns(
      [tall, compactA, compactB, compactC],
      2,
      estimateCardWeight,
    );
    expect(cols).toHaveLength(2);
    expect(cols[0]?.[0]?.entry.id).toBe("tall");
    expect(cols[1]?.length).toBeGreaterThanOrEqual(2);
    expect(cols.flat().map((item) => item.entry.id).sort()).toEqual([
      "compact-a",
      "compact-b",
      "compact-c",
      "tall",
    ]);

    const singleCol = distributeMasonryColumns([tall, compactA], 1, estimateCardWeight);
    expect(singleCol).toHaveLength(1);
    expect(singleCol[0]?.map((item) => item.entry.id)).toEqual([
      "tall",
      "compact-a",
    ]);
  });

  it("uses at least 2 masonry columns on mobile and scales up with width", () => {
    expect(computeMasonryColumnCount(0)).toBe(2);
    expect(computeMasonryColumnCount(360)).toBe(2);
    expect(computeMasonryColumnCount(640)).toBe(2);
    expect(computeMasonryColumnCount(960)).toBe(3);
    expect(computeMasonryColumnCount(956, true)).toBe(4); // 1280px with sidebar
    expect(computeMasonryColumnCount(1042, true)).toBe(4); // 1366px with sidebar
    expect(computeMasonryColumnCount(1116, true)).toBe(4); // 1440px with sidebar
    expect(computeMasonryColumnCount(1280)).toBe(4);
    expect(computeMasonryColumnCount(1600)).toBe(5);
    expect(computeMasonryColumnCount(3000)).toBe(6);
  });
});

describe("card media, site resolution, and excerpt helpers", () => {
  it("identifies avatar and site icon URLs while allowing genuine media images", () => {
    expect(
      isAvatarOrIconUrl("https://avatars.githubusercontent.com/u/9919?v=4"),
    ).toBe(true);
    expect(
      isAvatarOrIconUrl(
        "https://pbs.twimg.com/profile_images/182001/author_400x400.jpg",
      ),
    ).toBe(true);
    expect(isAvatarOrIconUrl("https://example.com/favicon.ico")).toBe(true);
    expect(
      isAvatarOrIconUrl("https://example.com/apple-touch-icon-180x180.png"),
    ).toBe(true);
    expect(isAvatarOrIconUrl("https://cdn.example.com/assets/logo.png")).toBe(
      true,
    );
    expect(
      isAvatarOrIconUrl("https://picx.zhimg.com/v2-abc123_l.jpg"),
    ).toBe(true);
    expect(
      isAvatarOrIconUrl("https://cdn.example.com/custom-pic.jpg", {
        authorAvatar: "https://cdn.example.com/custom-pic.jpg",
      }),
    ).toBe(true);

    expect(
      isAvatarOrIconUrl("https://cdn.example.com/photos/cover-2026.jpg"),
    ).toBe(false);
    expect(
      isAvatarOrIconUrl("https://i.ytimg.com/vi/abc123/maxresdefault.jpg"),
    ).toBe(false);
  });

  it("resolves video covers and media images while excluding avatars", () => {
    const videoPost = makeArticle(
      "v1",
      { kind: "video", coverUrl: null },
      {
        metadata: {
          videoPoster: "https://cdn.example.com/video/poster.jpg",
        },
      },
    );
    expect(resolveCardMedia(videoPost)).toEqual({
      url: "https://cdn.example.com/video/poster.jpg",
      kind: "video",
    });

    const avatarOnly = makeArticle(
      "a-avatar",
      {
        coverUrl: "https://pbs.twimg.com/profile_images/12345/pic.jpg",
      },
      {
        markdown: "Plain post text without media.",
      },
    );
    expect(resolveCardMedia(avatarOnly)).toBeNull();

    const avatarCoverWithBodyPhoto = makeArticle(
      "a-body-img",
      {
        coverUrl: "https://avatars.githubusercontent.com/u/1?v=4",
      },
      {
        markdown:
          "![avatar](https://example.com/user-avatar.png)\n\n![chart](https://cdn.example.com/media/architecture.png)",
      },
    );
    expect(resolveCardMedia(avatarCoverWithBodyPhoto)).toEqual({
      url: "https://cdn.example.com/media/architecture.png",
      kind: "image",
    });
  });

  it("uses bundled icons for Instagram and both Threads domains", () => {
    for (const [host, name, path] of [
      ["www.instagram.com", "Instagram", "/images/instagram-icon.png"],
      ["www.threads.net", "Threads", "/images/threads-icon.ico"],
      ["threads.com", "Threads", "/images/threads-icon.ico"],
    ] as const) {
      const article = makeArticle("post", { canonicalUrl: `https://${host}/post` });
      expect(resolveArticleSite(article)).toMatchObject({ name, iconUrl: path });
    }
  });

  it("resolves article site name, logo URL, and monogram", () => {
    const known = makeArticle("s1", {
      canonicalUrl: "https://mp.weixin.qq.com/s/test",
    });
    const knownSite = resolveArticleSite(known);
    expect(knownSite.name).toBe("微信公众号");
    expect(knownSite.iconUrl).toBe("https://mp.weixin.qq.com/favicon.ico");
    expect(knownSite.monogram).toBe("微");

    const explicit = makeArticle(
      "s2",
      { canonicalUrl: "https://blog.custom.dev/post" },
      {
        metadata: {
          siteName: "Custom Journal",
          siteIcon: "https://blog.custom.dev/icon.png",
        },
      },
    );
    const explicitSite = resolveArticleSite(explicit);
    expect(explicitSite.name).toBe("Custom Journal");
    expect(explicitSite.iconUrl).toBe("https://blog.custom.dev/icon.png");
    expect(explicitSite.monogram).toBe("C");
  });

  it("provides local preview data covering media, video covers, and avatar-filtered text cards", () => {
    const snapshot = createLocalPreviewSnapshot();
    expect(snapshot.articles.length).toBeGreaterThanOrEqual(6);

    const kinds = snapshot.articles.map((article) => resolveCardMedia(article)?.kind ?? "none");
    expect(kinds).toContain("image");
    expect(kinds).toContain("video");
    expect(kinds).toContain("none");

    // Preview cards with X and GitHub avatar URLs must resolve to no-image layout
    const xCard = snapshot.articles.find((a) => a.entry.id === "preview-4");
    const ghCard = snapshot.articles.find((a) => a.entry.id === "preview-7");
    expect(xCard && resolveCardMedia(xCard)).toBeNull();
    expect(ghCard && resolveCardMedia(ghCard)).toBeNull();

    const toggled = applyLocalPreviewFlag(snapshot, "preview-1", "isRead", true);
    expect(
      toggled.articles.find((a) => a.entry.id === "preview-1")?.entry.isRead,
    ).toBe(true);
    expect(
      snapshot.articles.find((a) => a.entry.id === "preview-1")?.entry.isRead,
    ).toBe(false);
  });
  it("resolves featured highlight preferring the latest noted mark with sentence window and styles", () => {
    const paragraph =
      "在持续多年的信息输入里，单靠收藏很快就会变成数字仓库。真正让知识留存下来的，是每一次划线都是在给未来的自己留下一盏路标，而批注则记录了当时为什么被打动。";
    const quote = "每一次划线都是在给未来的自己留下一盏路标";
    const start = paragraph.indexOf(quote);
    const end = start + quote.length;

    const article = makeArticle(
      "hl-priority",
      { title: "知识沉淀" },
      {
        marks: [
          {
            id: "old-noted",
            quote: "较早的带笔记划线",
            color: "yellow",
            style: "background",
            hasHighlight: true,
            note: "较早的想法",
            anchors: [{ block: 0, text: "较早的带笔记划线", start: 0, end: 8 }],
            createdAtSeconds: 100,
          },
          {
            id: "latest-noted",
            quote,
            color: "purple",
            style: "wavy",
            hasHighlight: true,
            note: "这是最新的一条带批注划线",
            anchors: [{ block: 1, text: paragraph, start, end }],
            createdAtSeconds: 200,
          },
          {
            id: "newer-unnoted",
            quote: "更新但没有批注的划线",
            color: "green",
            style: "underline",
            hasHighlight: true,
            anchors: [{ block: 2, text: "更新但没有批注的划线", start: 0, end: 10 }],
            createdAtSeconds: 300,
          },
        ],
      },
    );

    const preview = resolveCardPreview(article);
    expect(preview).toEqual({
      kind: "highlight",
      before: "真正让知识留存下来的，是",
      highlight: quote,
      after: "，而批注则记录了当时为什么被打动。",
      color: "purple",
      style: "wavy",
      hasHighlight: true,
      note: "这是最新的一条带批注划线",
    });
  });

  it("falls back to latest unnoted mark, then article note, then deduplicated first paragraph", () => {
    const unnotedOnly = makeArticle(
      "hl-unnoted",
      { title: "Unnoted" },
      {
        marks: [
          {
            id: "m1",
            quote: "Older mark",
            color: "yellow",
            style: "background",
            hasHighlight: true,
            anchors: [{ block: 0, text: "Older mark", start: 0, end: 10 }],
            createdAtSeconds: 10,
          },
          {
            id: "m2",
            quote: "thought only phrase",
            color: "blue",
            style: "underline",
            hasHighlight: false,
            anchors: [],
            createdAtSeconds: 20,
          },
        ],
      },
    );
    expect(resolveCardPreview(unnotedOnly)).toEqual({
      kind: "highlight",
      before: "",
      highlight: "thought only phrase",
      after: "",
      color: "blue",
      style: "underline",
      hasHighlight: false,
      note: undefined,
    });

    const withArticleNote = makeArticle(
      "note-only",
      { title: "Article Note", summary: "Original summary" },
      {
        note: { body: "  整篇读完后的**核心总结**，留待复盘。  ", editedAtMicros: 1 },
        markdown: "# Article Note\n\nFirst body paragraph.",
      },
    );
    expect(resolveCardPreview(withArticleNote)).toEqual({
      kind: "note",
      text: "整篇读完后的核心总结，留待复盘。",
    });

    const dedupParagraph = makeArticle(
      "first-para",
      { title: "设计系统里的克制原则", summary: "Fallback summary" },
      {
        markdown:
          "# 设计系统里的克制原则\n\n![cover](https://example.com/a.jpg)\n\n设计系统里的克制原则：好的界面不是把信息塞满，而是让每一处留白都有意义。\n\n第二段正文。",
      },
    );
    expect(resolveCardPreview(dedupParagraph)).toEqual({
      kind: "excerpt",
      text: "好的界面不是把信息塞满，而是让每一处留白都有意义。",
    });
  });
});

// Keep the pre-cache algorithm as an independent output oracle, including its
// whitespace, whole-string case folding, and stable-sort behavior.
function uncachedFilterArticles(
  articles: LibraryArticle[],
  index: ReturnType<typeof buildLibraryIndex>,
  options: Parameters<typeof filterArticles>[2],
) {
  const { filter, folder, tag, search, sort } = options;
  const text = search.trim().toLowerCase();
  return articles.filter((article) => {
    const entry = article.entry;
    if (filter === "unread" && (entry.isRead || entry.isArchived)) return false;
    if (filter === "starred" && !entry.isStarred) return false;
    if (filter === "archived" && !entry.isArchived) return false;
    const folders = index.articleFolders.get(entry.id) ?? [];
    const tags = index.articleTags.get(entry.id) ?? [];
    if (folder && !folders.some((item) => item.id === folder)) return false;
    if (tag && !tags.some((item) => item.id === tag)) return false;
    if (!text) return true;
    return [
      entry.title, entry.author, entry.summary,
      articleHostname(entry.canonicalUrl), article.markdown,
      article.note?.body ?? "",
      ...article.marks.map((mark) => `${mark.quote} ${mark.note ?? ""}`),
      ...folders.map((item) => item.name), ...tags.map((item) => item.name),
    ].join(" ").toLowerCase().includes(text);
  }).sort((a, b) => sort === "title"
    ? a.entry.title.localeCompare(b.entry.title)
    : sort === "oldest"
      ? a.entry.savedAtSeconds - b.entry.savedAtSeconds
      : b.entry.savedAtSeconds - a.entry.savedAtSeconds);
}

function searchSnapshot(): LibrarySnapshot {
  const article = makeArticle("a", {
    title: "标题 Alpha", author: "BETA", summary: "摘要 Gamma",
    canonicalUrl: "https://www.example.org/path", savedAtSeconds: 10,
    isStarred: true,
  }, {
    markdown: "正文 Delta İΣ 😀",
    note: { body: "笔记 Epsilon", editedAtMicros: 1 },
    marks: [{ id: "m", quote: "批注 Zeta", note: "Eta", color: "blue",
      style: "background", hasHighlight: true, anchors: [], createdAtSeconds: 1 }],
  });
  return {
    version: "1",
    articles: [article, makeArticle("b", {
      title: article.entry.title, savedAtSeconds: 10, isRead: true,
    }, { markdown: "" }), makeArticle("c", {
      title: "Other", savedAtSeconds: 5, isArchived: true,
      canonicalUrl: "invalid", author: "", summary: "",
    }, { markdown: "" })],
    folders: [{ id: "f", name: "文件夹 Theta" }],
    tags: [{ id: "t", name: "标签 Iota" }],
    entryFolders: [{ entryId: "a", folderId: "f" }],
    entryTags: [{ entryId: "a", tagId: "t" }],
  };
}

describe("search snapshot equivalence", () => {
  const ids = (articles: LibraryArticle[]) => articles.map((a) => a.entry.id);

  it("matches the original for empty, multilingual, boundary queries and every filter/sort", () => {
    const snapshot = searchSnapshot();
    const index = buildLibraryIndex(snapshot);
    for (const search of ["", " \n ", "ALPHA", "标题", "正文", "笔记", "批注",
      "文件夹", "标签", "i̇ς", "😀", "alpha beta", "beta 摘要", "gamma example.org",
      "example.org 正文", "😀 笔记", "epsilon 批注", "zeta eta", "eta 文件夹",
      "theta 标签", "alpha  example.com", "does not exist"]) {
      for (const filter of ["all", "unread", "starred", "archived"] as const) {
        for (const sort of ["newest", "oldest", "title"] as const) {
          for (const selection of [{}, { folder: "f" }, { tag: "t" },
            { folder: "f", tag: "t" }, { folder: "missing" }]) {
            const options = { search, filter, sort, ...selection };
            expect(ids(filterArticles(snapshot.articles, index, options)))
              .toEqual(ids(uncachedFilterArticles(snapshot.articles, index, options)));
          }
        }
      }
    }
    for (const sort of ["newest", "oldest", "title"] as const) {
      expect(ids(filterArticles(snapshot.articles, index, {
        filter: "all", search: "alpha", sort,
      }))).toEqual(["a", "b"]); // Equal keys retain snapshot order.
    }
    expect(ids(snapshot.articles)).toEqual(["a", "b", "c"]);
  });

  const updates: Array<[string, (s: LibrarySnapshot) => LibrarySnapshot, string]> = [
    ["title", (s) => ({ ...s, articles: s.articles.map((a) => ({ ...a,
      entry: { ...a.entry, title: "replacement" } })) }), "alpha"],
    ["author/summary/url", (s) => ({ ...s, articles: s.articles.map((a) => ({ ...a,
      entry: { ...a.entry, author: "replacement", summary: "replacement",
        canonicalUrl: "https://replacement.test" } })) }), "example.org"],
    ["body", (s) => ({ ...s, articles: s.articles.map((a) => ({ ...a, markdown: "replacement" })) }), "正文"],
    ["note", (s) => ({ ...s, articles: s.articles.map((a) => ({ ...a, note: undefined })) }), "笔记"],
    ["mark quote", (s) => ({ ...s, articles: s.articles.map((a) => ({ ...a,
      marks: a.marks.map((m) => ({ ...m, quote: "replacement" })) })) }), "批注"],
    ["mark note", (s) => ({ ...s, articles: s.articles.map((a) => ({ ...a,
      marks: a.marks.map((m) => ({ ...m, note: "replacement" })) })) }), "zeta eta"],
    ["mark deletion", (s) => ({ ...s, articles: s.articles.map((a) => ({ ...a, marks: [] })) }), "批注"],
    ["folder rename", (s) => ({ ...s, folders: [{ id: "f", name: "replacement" }] }), "文件夹"],
    ["tag rename", (s) => ({ ...s, tags: [{ id: "t", name: "replacement" }] }), "标签"],
    ["folder unlink", (s) => ({ ...s, entryFolders: [] }), "文件夹"],
    ["tag deletion", (s) => ({ ...s, tags: [] }), "标签"],
    ["article deletion", (s) => ({ ...s, articles: s.articles.slice(1) }), "正文"],
    ["account switch with reused IDs", (s) => ({ ...s,
      articles: [makeArticle("a", { title: "replacement" })],
      folders: [], tags: [], entryFolders: [], entryTags: [],
    }), "正文"],
  ];
  for (const [name, update, oldText] of updates) {
    it(`invalidates after ${name}, even with unchanged version`, () => {
      const before = searchSnapshot();
      const oldIndex = buildLibraryIndex(before);
      const options = { filter: "all", search: oldText, sort: "newest" } as const;
      expect(filterArticles(before.articles, oldIndex, options).length).toBeGreaterThan(0);
      const after = update(before);
      const newIndex = buildLibraryIndex(after);
      for (const search of [oldText, "replacement", "", "alpha", "文件夹", "标签"]) {
        const next = { ...options, search };
        expect(ids(filterArticles(after.articles, newIndex, next)))
          .toEqual(ids(uncachedFilterArticles(after.articles, newIndex, next)));
      }
      expect(filterArticles(after.articles, newIndex, options)).toEqual([]);
      expect(filterArticles(before.articles, oldIndex, options).length).toBeGreaterThan(0);
    });
  }

  it("normalizes lazily per eligible article and index, not per keystroke or ID", () => {
    const snapshot = searchSnapshot();
    const article = snapshot.articles[0]!;
    let reads = 0;
    Object.defineProperty(article, "markdown", { get() { reads++; return "正文"; } });
    Object.freeze(article.entry);
    Object.freeze(article.marks);
    Object.freeze(article);
    const index = buildLibraryIndex(snapshot);
    const options = { filter: "all", search: "", sort: "newest" } as const;
    for (const search of ["", " \t\n "]) filterArticles(snapshot.articles, index, { ...options, search });
    filterArticles(snapshot.articles, index, { ...options, search: "正文", folder: "missing" });
    filterArticles(snapshot.articles, index, { ...options, search: "正文", filter: "archived" });
    expect(reads).toBe(0);
    for (const search of ["正", "正文", "missing"]) filterArticles(snapshot.articles, index, { ...options, search });
    expect(reads).toBe(1);
    filterArticles(snapshot.articles, buildLibraryIndex(snapshot), { ...options, search: "正文" });
    expect(reads).toBe(2); // A new lifecycle never shares even the same object.
    const replacement = makeArticle("a", {}, { markdown: "new body" });
    expect(ids(filterArticles([replacement], index, { ...options, search: "new body" }))).toEqual(["a"]);
    expect(filterArticles([replacement], index, { ...options, search: "正文" })).toEqual([]);
  });
});
