import { expect, test, type Locator, type Page } from "@playwright/test";

const card = (page: Page, id: string) =>
  page.locator(`[data-board-card="note:memory-${id}"]`);
const zoom = (page: Page) => page.locator(".wb-zoom-label").innerText();
const scrollRange = (element: Locator) =>
  element.evaluate((node) => node.scrollHeight - node.clientHeight);

async function wheelOver(
  page: Page,
  target: Locator,
  deltaY: number,
  modifier?: "Control" | "Meta",
  position?: { x: number; y: number },
) {
  await target.hover(position ? { position } : {});
  if (modifier) await page.keyboard.down(modifier);
  try {
    await page.mouse.wheel(0, deltaY);
    // Flush the input frame and React's viewport update; no arbitrary sleeps.
    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        }),
    );
  } finally {
    if (modifier) await page.keyboard.up(modifier);
  }
}

test.use({ viewport: { width: 1440, height: 1000 } });
test.beforeEach(async ({ page }) => {
  await page.goto("/zh/whiteboard-test");
  await expect(page.locator(".react-flow__node")).toHaveCount(9);
});

test("ordinary wheel over a short image or text card zooms around the pointer", async ({
  page,
}) => {
  const picture = card(page, "postcard");
  const image = picture.locator("img");
  await expect
    .poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);
  expect(
    await scrollRange(picture.locator(".wb-card-body")),
  ).toBeLessThanOrEqual(1);
  const beforeZoom = await zoom(page);
  const before = await image.boundingBox();
  await wheelOver(page, image, 100);
  await expect(page.locator(".wb-zoom-label")).not.toHaveText(beforeZoom);
  const after = await image.boundingBox();
  expect(
    Math.abs(before!.x + before!.width / 2 - after!.x - after!.width / 2),
  ).toBeLessThan(2);
  expect(
    Math.abs(before!.y + before!.height / 2 - after!.y - after!.height / 2),
  ).toBeLessThan(2);
  const textZoom = await zoom(page);
  await wheelOver(page, card(page, "title").locator("h2"), 100);
  await expect(page.locator(".wb-zoom-label")).not.toHaveText(textZoom);
});

test("content that overflows scrolls natively, never zooms at its edges, and still accepts Ctrl-wheel", async ({
  page,
}) => {
  const picture = card(page, "postcard");
  const note = picture.getByRole("textbox", { name: "便签", exact: true });
  const body = picture.locator(".wb-card-body");
  await note.fill(
    Array.from(
      { length: 24 },
      (_, i) => `Learning note ${i + 1}: remember this detail.`,
    ).join("\n"),
  );
  await note.evaluate((element: HTMLTextAreaElement) => element.blur());
  await expect.poll(() => scrollRange(body)).toBeGreaterThan(20);
  await body.evaluate((element) => {
    element.scrollTop = 0;
  });
  const initial = await zoom(page);
  await wheelOver(page, body, -120, undefined, { x: 10, y: 10 });
  await expect(page.locator(".wb-zoom-label")).toHaveText(initial);
  expect(await body.evaluate((element) => element.scrollTop)).toBe(0);
  await wheelOver(page, body, 180, undefined, { x: 10, y: 10 });
  await expect
    .poll(() => body.evaluate((element) => element.scrollTop))
    .toBeGreaterThan(0);
  await expect(page.locator(".wb-zoom-label")).toHaveText(initial);
  await body.evaluate((element) => {
    element.scrollTop = element.scrollHeight;
  });
  const bottom = await body.evaluate((element) => element.scrollTop);
  await wheelOver(page, body, 180, undefined, { x: 10, y: 10 });
  await expect(page.locator(".wb-zoom-label")).toHaveText(initial);
  expect(await body.evaluate((element) => element.scrollTop)).toBe(bottom);
  await wheelOver(page, body, -40, "Control", { x: 10, y: 10 });
  await expect(page.locator(".wb-zoom-label")).not.toHaveText(initial);
  expect(await body.evaluate((element) => element.scrollTop)).toBe(bottom);
});

for (const modifier of ["Control", "Meta"] as const) {
  test(`${modifier}-wheel zooms through a focused editor without changing focus, selection or page scale`, async ({
    page,
  }) => {
    const picture = card(page, "postcard");
    const note = picture.getByRole("textbox", { name: "便签", exact: true });
    await note.fill("Short note");
    await note.evaluate((element: HTMLTextAreaElement) =>
      element.setSelectionRange(5, 5),
    );
    expect(
      await scrollRange(picture.locator(".wb-card-body")),
    ).toBeLessThanOrEqual(1);
    const initial = await zoom(page);
    const pixelRatio = await page.evaluate(() => devicePixelRatio);
    await wheelOver(page, note, 100);
    await expect(page.locator(".wb-zoom-label")).toHaveText(initial);
    await expect(note).toBeFocused();
    await wheelOver(page, note, -40, modifier);
    await expect(page.locator(".wb-zoom-label")).not.toHaveText(initial);
    await expect(note).toHaveValue("Short note");
    await expect(note).toBeFocused();
    expect(
      await note.evaluate((element: HTMLTextAreaElement) => [
        element.selectionStart,
        element.selectionEnd,
      ]),
    ).toEqual([5, 5]);
    expect(await page.evaluate(() => devicePixelRatio)).toBe(pixelRatio);
    await note.evaluate((element: HTMLTextAreaElement) => element.blur());
    const blurred = await zoom(page);
    await wheelOver(page, note, 100);
    await expect(page.locator(".wb-zoom-label")).not.toHaveText(blurred);
  });
}

test("pinch-style wheel reaches the canvas through the inline list editor", async ({
  page,
}) => {
  const input = card(page, "ai").getByRole("textbox", {
    name: "列表第 1 项",
    exact: true,
  });
  await input.focus();
  await input.evaluate((element: HTMLTextAreaElement) =>
    element.setSelectionRange(1, 1),
  );
  const text = await input.inputValue();
  const initial = await zoom(page);
  await wheelOver(page, input, -40, "Control");
  await expect(page.locator(".wb-zoom-label")).not.toHaveText(initial);
  await expect(input).toHaveValue(text);
  await expect(input).toBeFocused();
  expect(
    await input.evaluate(
      (element: HTMLTextAreaElement) => element.selectionStart,
    ),
  ).toBe(1);
});

test("component sidebar and frame tray do not turn their wheel input into canvas zoom", async ({
  page,
}) => {
  const initial = await zoom(page);
  await page.locator(".wb-library-toggle").click();
  const panel = page.locator(".wb-library-scroll");
  await expect.poll(() => scrollRange(panel)).toBeGreaterThan(0);
  await wheelOver(page, panel, 240);
  await expect
    .poll(() => panel.evaluate((element) => element.scrollTop))
    .toBeGreaterThan(0);
  await expect(page.locator(".wb-zoom-label")).toHaveText(initial);
  await page.getByRole("button", { name: "关闭面板", exact: true }).click();
  await page.getByRole("button", { name: "视频截帧", exact: true }).click();
  await wheelOver(page, page.locator(".wb-frame-preview").first(), 150);
  await expect(page.locator(".wb-zoom-label")).toHaveText(initial);
});

test("the independent player keeps its wheel protection and playback instance", async ({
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
    element.dataset.instance = "wheel-test";
  });
  const initial = await zoom(page);
  await wheelOver(page, video, 120);
  await expect(page.locator(".wb-zoom-label")).toHaveText(initial);
  await wheelOver(page, video, -40, "Control");
  await expect(page.locator(".wb-zoom-label")).toHaveText(initial);
  await expect(video).toHaveAttribute("data-instance", "wheel-test");
  expect(
    await video.evaluate((element: HTMLVideoElement) => element.currentTime),
  ).toBeCloseTo(2, 0);
});
