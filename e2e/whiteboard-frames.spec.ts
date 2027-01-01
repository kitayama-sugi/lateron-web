import { expect, test } from "@playwright/test";

const key = 'lateron.whiteboard.v1:["preview","memory-board-demo"]';
test.use({ viewport: { width: 1440, height: 1000 } });
test.beforeEach(async ({ page }) => {
  await page.goto("/zh/whiteboard-test");
  await expect(page.locator(".react-flow__node")).toHaveCount(9);
});

test("frame strip shows timestamped images and replays the actual local video", async ({
  page,
}) => {
  await page.getByRole("button", { name: "视频截帧", exact: true }).click();
  await expect(page.locator(".wb-frame-preview")).toHaveCount(3);
  await expect(page.locator(".wb-frame-strip")).toContainText(
    "不代表已接通插件截图同步",
  );
  const frames = page.locator(".wb-frame-preview");
  await expect(frames.nth(0)).toHaveAttribute(
    "data-frame-id",
    "frame:memory:0",
  );
  await expect(frames.nth(1)).toHaveAttribute(
    "data-frame-id",
    "frame:memory:1",
  );
  await expect(frames.nth(2)).toHaveAttribute(
    "data-frame-id",
    "frame:memory:2",
  );
  for (const image of await frames.locator("img").all())
    await expect
      .poll(() =>
        image.evaluate((element: HTMLImageElement) => element.naturalWidth),
      )
      .toBeGreaterThan(0);
  await frames.nth(1).locator(".wb-frame-replay").click();
  await expect
    .poll(() =>
      page
        .locator("video")
        .evaluate((video: HTMLVideoElement) => video.currentTime),
    )
    .toBeGreaterThanOrEqual(4);
  await expect(page.locator(".react-flow__node")).toHaveCount(9);
});

test("new frames form a timeline without rearranging existing cards and persist after reload", async ({
  page,
}) => {
  const before = await page
    .locator(".react-flow__node")
    .evaluateAll((nodes) =>
      Object.fromEntries(
        nodes.map((node) => [
          (node as HTMLElement).dataset.id,
          (node as HTMLElement).style.transform,
        ]),
      ),
    );
  await page.getByRole("button", { name: "视频截帧", exact: true }).click();
  await page.getByRole("button", { name: "放入全部截帧", exact: true }).click();
  await expect(page.locator(".react-flow__node")).toHaveCount(12);
  const stored = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)!),
    key,
  );
  const entries = [0, 1, 2].map(
    (index) => stored.entries[`frame:memory:${index}`],
  );
  expect(entries[0].position.y).toBe(entries[1].position.y);
  expect(entries[1].position.y).toBe(entries[2].position.y);
  expect(entries[0].position.x).toBeLessThan(entries[1].position.x);
  expect(entries[1].position.x).toBeLessThan(entries[2].position.x);
  for (const [id, position] of Object.entries(before))
    expect(
      await page
        .locator(`.react-flow__node[data-id="${id}"]`)
        .evaluate((node) => (node as HTMLElement).style.transform),
    ).toBe(position);
  await page.reload();
  await expect(page.locator(".react-flow__node")).toHaveCount(12);
  await page.getByRole("button", { name: "视频截帧", exact: true }).click();
  for (const button of await page
    .locator(".wb-frame-preview-meta > .wb-icon")
    .all())
    await expect(button).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "查看白板中的截帧", exact: true }),
  ).toBeVisible();
});

test("manual frame notes join the timeline only after receiving an image and a timestamp", async ({
  page,
}) => {
  await page.getByRole("button", { name: "视频截帧", exact: true }).click();
  await page.getByRole("button", { name: "添加截帧笔记", exact: true }).click();
  await expect(page.locator(".react-flow__node.selected")).toHaveCount(1);
  const id = await page
    .locator(".react-flow__node.selected")
    .getAttribute("data-id");
  await page.locator(".wb-composer-block summary").first().click();
  await page
    .getByLabel("图片地址", { exact: true })
    .fill("/preview/memory-frame-4.jpg");
  await page.locator(".wb-composer-block summary").last().click();
  await page.getByLabel("时间（秒）", { exact: true }).fill("1.25");
  await page.getByRole("button", { name: "视频截帧", exact: true }).click();
  await expect(page.locator(".wb-frame-preview")).toHaveCount(4);
  await expect(page.locator(".wb-frame-preview").nth(1)).toHaveAttribute(
    "data-frame-id",
    id!,
  );
  await expect(
    page.locator(".wb-frame-preview").nth(1).locator("img"),
  ).toHaveAttribute("src", "/preview/memory-frame-4.jpg");
  await page.reload();
  await page.getByRole("button", { name: "视频截帧", exact: true }).click();
  await expect(page.locator(`[data-frame-id="${id}"]`)).toHaveCount(1);
});

test("zooming preserves the video element and exits the lightweight drawing state", async ({
  page,
}) => {
  const video = page.locator("video");
  await expect
    .poll(() =>
      video.evaluate((element: HTMLVideoElement) => element.readyState),
    )
    .toBeGreaterThanOrEqual(1);
  await video.evaluate((element: HTMLVideoElement) => {
    element.currentTime = 2;
    element.dataset.instance = "original";
  });
  for (let i = 0; i < 3; i++) {
    await page.getByRole("button", { name: "放大画布", exact: true }).click();
    await page.getByRole("button", { name: "缩小画布", exact: true }).click();
  }
  await expect(video).toHaveAttribute("data-instance", "original");
  expect(
    await video.evaluate((element: HTMLVideoElement) => element.currentTime),
  ).toBeCloseTo(2, 0);
  await expect(page.locator(".wb-stage")).not.toHaveAttribute(
    "data-moving",
    "true",
  );
  await page.getByRole("button", { name: "拖动画布", exact: true }).click();
  const stage = await page.locator(".wb-stage").boundingBox();
  if (!stage) throw new Error("Canvas was not found");
  await page.mouse.move(stage.x + 10, stage.y + 10);
  await page.mouse.down();
  await page.mouse.move(stage.x + 90, stage.y + 70, { steps: 4 });
  await expect(page.locator(".wb-stage")).toHaveAttribute(
    "data-moving",
    "true",
  );
  await expect(page.locator(".react-flow__background")).toHaveCSS(
    "display",
    "none",
  );
  await expect(video).toBeVisible();
  await expect(video).toHaveAttribute("data-instance", "original");
  await page.mouse.up();
  await expect(page.locator(".wb-stage")).not.toHaveAttribute(
    "data-moving",
    "true",
  );
  await expect(page.locator(".react-flow__background")).not.toHaveCSS(
    "display",
    "none",
  );
});
