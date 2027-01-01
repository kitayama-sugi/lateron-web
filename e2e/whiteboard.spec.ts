import { expect, test, type Locator, type Page } from "@playwright/test";

const key = 'lateron.whiteboard.v1:["preview","memory-board-demo"]';
const node = (page: Page, id: string) =>
  page.locator(`.react-flow__node[data-id="${id}"]`);
const boardCard = (page: Page, id: string) =>
  page.locator(`[data-board-card="${id}"]`);
const sizes = (target: Locator) =>
  target.evaluate((element) => ({
    width: parseFloat((element as HTMLElement).style.width),
    height: parseFloat((element as HTMLElement).style.height),
  }));
const stored = (page: Page) =>
  page.evaluate(
    (key) =>
      JSON.parse(localStorage.getItem(key) || '{"entries":{},"links":[]}'),
    key,
  );

async function drag(
  page: Page,
  target: Locator,
  dx: number,
  dy: number,
  fraction = 0.3,
) {
  const box = await target.boundingBox();
  if (!box) throw new Error("The resize/drag control was not found");
  const x = box.x + box.width * fraction;
  const y = box.y + box.height * fraction;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 8 });
  await page.mouse.up();
}

test.use({ viewport: { width: 1440, height: 1000 } });
test.beforeEach(async ({ page }) => {
  await page.goto("/zh/whiteboard-test");
  await expect(page.locator(".react-flow__node")).toHaveCount(9);
});

test("guest board has one clean native player and composable cards without auth/API traffic", async ({
  page,
}) => {
  const api: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.startsWith("/api"))
      api.push(request.url());
  });
  await page.reload();
  await expect(page.locator("[data-board-video]")).toHaveCount(1);
  await expect(page.locator("[data-board-card]")).toHaveCount(8);
  await expect(page.locator(".wb-player > video")).toHaveAttribute(
    "controls",
    "",
  );
  await expect(
    page.locator(
      ".wb-player button,.wb-player .wb-card-head,.wb-player .wb-block",
    ),
  ).toHaveCount(0);
  expect(
    await page
      .locator("video")
      .evaluate((video: HTMLVideoElement) => video.readyState),
  ).toBeGreaterThanOrEqual(1);
  await expect(page.getByText("免登录预览", { exact: true })).toBeVisible();
  expect(api).toEqual([]);
});

test("card edges change width and height independently, corners change both, and geometry persists", async ({
  page,
}) => {
  const target = node(page, "note:memory-knowledge");
  await target.locator(".wb-card-head").click({ position: { x: 90, y: 15 } });
  const original = await sizes(target);
  await drag(page, target.locator(".wb-resize-edge.right"), 62, 0);
  const wider = await sizes(target);
  expect(wider.width).toBeGreaterThan(original.width + 40);
  expect(wider.height).toBeCloseTo(original.height, 0);
  await drag(page, target.locator(".wb-resize-edge.bottom"), 0, 54);
  const taller = await sizes(target);
  expect(taller.height).toBeGreaterThan(wider.height + 40);
  expect(taller.width).toBeCloseTo(wider.width, 0);
  await drag(page, target.locator(".wb-resize-handle.left.top"), -20, -17, 0.5);
  const resized = await sizes(target);
  expect(resized.width).toBeGreaterThan(taller.width);
  expect(resized.height).toBeGreaterThan(taller.height);
  const position = (await stored(page)).entries["note:memory-knowledge"]
    .position;
  expect(position.x).toBeLessThan(770);
  expect(position.y).toBeLessThan(28);
  const savedSize = (await stored(page)).entries["note:memory-knowledge"].size;
  await page.reload();
  await expect(target).toHaveCSS("width", `${savedSize.width}px`);
  await expect(target).toHaveCSS("height", `${savedSize.height}px`);
  expect(
    (await stored(page)).entries["note:memory-knowledge"].position,
  ).toEqual(position);
});

test("the video resizes both axes without an aspect lock or inserted content blocks", async ({
  page,
}) => {
  const target = node(page, "video:memory-board-demo");
  await target.locator(".wb-video-node").hover();
  await target.locator(".wb-video-grip").click();
  const original = await sizes(target);
  await drag(page, target.locator(".wb-resize-edge.right"), 50, 0);
  const wider = await sizes(target);
  expect(wider.width).toBeGreaterThan(original.width);
  expect(wider.height).toBeCloseTo(original.height, 0);
  await drag(page, target.locator(".wb-resize-edge.bottom"), 0, 55);
  const taller = await sizes(target);
  expect(taller.height).toBeGreaterThan(wider.height);
  expect(taller.width).toBeCloseTo(wider.width, 0);
  await page.locator(".wb-library-toggle").click();
  await page.getByRole("button", { name: "添加 正文", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("视频播放器是独立组件");
  expect(
    (await stored(page)).entries["video:memory-board-demo"].composition,
  ).toBeUndefined();
  await expect(page.locator(".react-flow__node")).toHaveCount(9);
  await expect(target.locator(".wb-player > video")).toHaveCount(1);
  const savedSize = (await stored(page)).entries["video:memory-board-demo"]
    .size;
  await page.reload();
  await expect(target).toHaveCSS("width", `${savedSize.width}px`);
  await expect(target).toHaveCSS("height", `${savedSize.height}px`);
});

test("templates and blocks can be combined, edited, reordered, removed and saved", async ({
  page,
}) => {
  await node(page, "note:memory-knowledge")
    .locator(".wb-card-head")
    .click({ position: { x: 90, y: 15 } });
  await page.locator(".wb-library-toggle").click();
  await page
    .getByRole("button", { name: "插入 空白组合", exact: true })
    .click();
  await expect(page.locator(".react-flow__node.selected")).toHaveCount(1);
  const selected = page.locator(".react-flow__node.selected");
  const id = await selected.getAttribute("data-id");
  if (!id) throw new Error("The new card was not selected");
  await page.getByLabel("卡片名称", { exact: true }).fill("我的自由组合");
  await page.getByRole("button", { name: "添加积木", exact: true }).click();
  await page.getByRole("button", { name: "添加 正文", exact: true }).click();
  await page.locator(".wb-composer-block summary").click();
  await page
    .getByLabel("正文 内容", { exact: true })
    .fill("主动回忆让学习更有效。");
  await expect(selected).toContainText("主动回忆让学习更有效。");
  await page.getByRole("button", { name: "添加积木", exact: true }).click();
  await page.getByRole("button", { name: "添加 图片", exact: true }).click();
  await page.locator(".wb-composer-block summary").last().click();
  await page
    .getByLabel("图片地址", { exact: true })
    .fill("/preview/memory-brain.svg");
  await page.getByLabel("组合布局", { exact: true }).selectOption("columns");
  await page.getByRole("button", { name: "淡蓝", exact: true }).click();
  await page
    .locator(".wb-composer-block")
    .last()
    .getByRole("button", { name: "上移积木" })
    .click();
  const composition = (await stored(page)).entries[id].composition;
  expect(
    composition.blocks.map((block: { type: string }) => block.type),
  ).toEqual(["image", "text"]);
  expect(composition.layout).toBe("columns");
  expect(composition.tone).toBe("blue");
  await page
    .locator(".wb-composer-block")
    .first()
    .getByRole("button", { name: "删除积木" })
    .click();
  expect((await stored(page)).entries[id].composition.blocks).toHaveLength(1);
  await page.reload();
  await expect(boardCard(page, id)).toContainText("我的自由组合");
  await expect(boardCard(page, id)).toContainText("主动回忆让学习更有效。");
  await expect(boardCard(page, id)).toHaveClass(/wb-tone-blue/);
  await expect(boardCard(page, id).locator(".wb-card-body")).toHaveClass(
    /wb-layout-columns/,
  );
});

test("a component can be dragged onto a card and a template onto the canvas", async ({
  page,
}) => {
  await page.locator(".wb-library-toggle").click();
  const target = boardCard(page, "note:memory-knowledge");
  await page
    .getByRole("button", { name: "添加 分隔线", exact: true })
    .dragTo(target);
  expect(
    (await stored(page)).entries["note:memory-knowledge"].composition.blocks.at(
      -1,
    ).type,
  ).toBe("divider");
  await expect(page.locator(".react-flow__node")).toHaveCount(9);
  await page
    .getByRole("button", { name: "卡片模板 & 内容积木", exact: true })
    .click();
  await page
    .getByRole("button", { name: "插入 空白组合", exact: true })
    .dragTo(page.locator(".react-flow__pane"), {
      targetPosition: { x: 410, y: 880 },
    });
  await expect(page.locator(".react-flow__node")).toHaveCount(10);
  await expect(page.locator(".react-flow__node.selected")).toHaveCount(1);
});

test("inline notes synchronize across tabs and setting cards aside preserves their composition", async ({
  page,
  context,
}) => {
  const second = await context.newPage();
  await second.goto("/zh/whiteboard-test");
  await expect(second.locator(".react-flow__node")).toHaveCount(9);
  const quote = boardCard(page, "note:memory-quote");
  await quote
    .getByRole("textbox", { name: "便签" })
    .fill("这是我自己的记忆方法。\n每天练习一次主动回忆。");
  await expect(
    boardCard(second, "note:memory-quote").getByRole("textbox", {
      name: "便签",
    }),
  ).toHaveValue("这是我自己的记忆方法。\n每天练习一次主动回忆。");
  const before = (await stored(page)).entries["note:memory-quote"];
  await quote.hover();
  await quote.getByRole("button", { name: "从白板移出" }).click();
  await expect(quote).toHaveCount(0);
  await expect(boardCard(second, "note:memory-quote")).toHaveCount(0);
  const after = (await stored(page)).entries["note:memory-quote"];
  expect(after.composition).toEqual(before.composition);
  expect(after.size).toEqual(before.size);
  expect(after.position).toEqual(before.position);
  await page.getByRole("button", { name: "已收起", exact: true }).click();
  await page
    .locator(".wb-drawer-item")
    .getByRole("button", { name: "放回白板" })
    .click();
  await expect(quote.getByRole("textbox", { name: "便签" })).toHaveValue(
    "这是我自己的记忆方法。\n每天练习一次主动回忆。",
  );
  await expect(boardCard(second, "note:memory-quote")).toHaveCount(1);
  await second.close();
});

test("reading text can be selected without moving its card or opening the composer", async ({
  page,
}) => {
  const target = node(page, "note:memory-reading");
  const geometry = () =>
    target.evaluate((element) => {
      const { transform, width, height } = (element as HTMLElement).style;
      return { transform, width, height };
    });
  const before = await geometry();
  const text = target.locator('[data-block-type="text"]').first();
  await text.dblclick({ position: { x: 35, y: 10 } });
  await expect(page.locator(".wb-library-panel")).toHaveCount(0);
  expect(
    await page.evaluate(() => window.getSelection()?.toString().trim()),
  ).toBeTruthy();
  expect(await geometry()).toEqual(before);
  await drag(page, text, 120, 0, 0.1);
  expect(
    await page.evaluate(() => window.getSelection()?.toString().trim()),
  ).toBeTruthy();
  expect(await geometry()).toEqual(before);
});

test("blocks detach with their sources, move into another composition and survive reload", async ({
  page,
}) => {
  const source = boardCard(page, "note:memory-knowledge");
  await source.hover();
  await source.getByRole("button", { name: "编辑组合", exact: true }).click();
  const sourceBlock = page.locator(
    '.wb-composer-block[data-composer-block="note:memory-knowledge:block:0"]',
  );
  await sourceBlock
    .getByRole("button", { name: "拆为独立卡片", exact: true })
    .click();
  await expect(page.locator(".react-flow__node")).toHaveCount(10);
  await expect(page.locator(".react-flow__node.selected")).toHaveCount(1);
  const id = await page
    .locator(".react-flow__node.selected")
    .getAttribute("data-id");
  if (!id) throw new Error("The detached card was not selected");
  const doc = await stored(page);
  expect(
    doc.entries[id].composition.blocks.map(
      (block: { type: string }) => block.type,
    ),
  ).toEqual(["image", "source"]);
  expect(doc.entries[id].composition.blocks[1]).toMatchObject({
    startMs: 4000,
  });
  await expect(source.locator('[data-block-type="image"]')).toHaveCount(0);
  const detachedBlock = page.locator(".wb-composer-block").first();
  await detachedBlock.locator("summary").click();
  await detachedBlock
    .getByLabel("移入其他组合", { exact: true })
    .selectOption("note:memory-quote");
  await expect(page.getByLabel("卡片名称", { exact: true })).toHaveValue(
    "值得记住",
  );
  const updated = await stored(page);
  expect(
    updated.entries[id].composition.blocks.map(
      (block: { type: string }) => block.type,
    ),
  ).toEqual(["source"]);
  const quoteBlocks = updated.entries["note:memory-quote"].composition.blocks;
  expect(quoteBlocks.at(-2)).toMatchObject({
    type: "image",
    url: "/preview/memory-brain.svg",
  });
  expect(quoteBlocks.at(-1)).toMatchObject({ type: "source", startMs: 4000 });
  await page.reload();
  await expect(
    boardCard(page, "note:memory-quote").locator(
      '[data-block-type="image"] img',
    ),
  ).toHaveAttribute("src", "/preview/memory-brain.svg");
  await expect(source.locator('[data-block-type="image"]')).toHaveCount(0);
});

for (const viewport of [
  { width: 916, height: 653 },
  { width: 390, height: 844 },
]) {
  test.describe(`initial preview at ${viewport.width}px`, () => {
    test.use({ viewport });
    test("fits the reading column, and all cards on desktop, without clipping", async ({
      page,
    }) => {
      const stage = await page.locator(".wb-stage").boundingBox();
      if (!stage) throw new Error("Canvas was not found");
      const cards =
        viewport.width >= 700
          ? page.locator(".react-flow__node")
          : page.locator(
              '.react-flow__node[data-id="video:memory-board-demo"], .react-flow__node[data-id="note:memory-title"]',
            );
      for (const card of await cards.all()) {
        const box = await card.boundingBox();
        if (!box) throw new Error("Card was not found");
        expect(box.x).toBeGreaterThanOrEqual(stage.x);
        expect(box.x + box.width).toBeLessThanOrEqual(stage.x + stage.width);
        expect(box.y).toBeGreaterThanOrEqual(stage.y);
        expect(box.y + box.height).toBeLessThanOrEqual(
          stage.y + stage.height - 70,
        );
      }
    });
  });
}

test("a saved viewport takes precedence over the initial fit after resizing and reloading", async ({
  page,
}) => {
  const label = page.locator(".wb-zoom-label");
  const initial = await label.textContent();
  await page.getByRole("button", { name: "放大画布", exact: true }).click();
  await expect(label).not.toHaveText(initial!);
  await expect.poll(async () => (await stored(page)).viewport).toBeDefined();
  const viewport = (await stored(page)).viewport;
  await page.setViewportSize({ width: 916, height: 653 });
  await page.reload();
  await expect(page.locator(".react-flow__node")).toHaveCount(9);
  await expect(label).toHaveText(`${Math.round(viewport.zoom * 100)}%`);
  expect((await stored(page)).viewport).toEqual(viewport);
});
