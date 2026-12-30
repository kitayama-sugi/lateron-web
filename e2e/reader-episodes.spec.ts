import { expect, test } from "@playwright/test";

test.beforeEach(async ({ context }) => {
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin === "http://127.0.0.1:4179") return route.continue();
    if (["www.youtube.com", "player.bilibili.com"].includes(url.hostname))
      return route.fulfill({
        contentType: "text/html",
        body: "<!doctype html><title>Official player fixture</title>",
      });
    return route.abort();
  });
});

test("YouTube switches official embeds without custom media or extension collection", async ({
  page,
}) => {
  const requests: string[] = [];
  page.on("request", (request) => {
    if (/\.(mp4|m4a)(?:\?|$)|googlevideo/.test(request.url()))
      requests.push(request.url());
  });
  await page.goto("/zh/reader-episodes-test");
  await expect(page.locator("iframe")).toHaveAttribute(
    "src",
    /youtube\.com\/embed\/abcDEF12345/,
  );
  const menu = page.getByRole("combobox", { name: "选集" });
  await menu.selectOption("2");
  await expect(page.locator("iframe")).toHaveAttribute(
    "src",
    /youtube\.com\/embed\/ZYXwvut9876/,
  );
  await expect(menu.locator('option[value="3"]')).toBeDisabled();
  await expect(page.locator("video, audio")).toHaveCount(0);
  expect(requests).toEqual([]);
});

test("saved sentence replay seeks the official YouTube embed and supports repeat requests", async ({
  page,
}) => {
  await page.goto("/zh/reader-episodes-test");
  await page.getByRole("button", { name: "回听原句" }).click();
  await expect(page.locator("iframe")).toHaveAttribute("src", /start=1/);
  await page.getByRole("button", { name: "回听原句" }).click();
  await expect(page.locator("iframe")).toHaveAttribute("src", /autoplay=1/);
});

test("Bilibili uses the documented part and replay timestamp parameters", async ({
  page,
}) => {
  await page.goto("/zh/reader-episodes-test?bilibili");
  await expect(page.locator("iframe")).toHaveAttribute(
    "src",
    /player\.bilibili\.com\/player\.html.*p=1/,
  );
  await page.getByRole("combobox", { name: "选集" }).selectOption("2");
  await expect(page.locator("iframe")).toHaveAttribute("src", /p=2/);
  await page.getByRole("button", { name: "回听原句" }).click();
  await expect(page.locator("iframe")).toHaveAttribute("src", /p=1.*t=1\.25/);
  await expect(page.locator("video, audio")).toHaveCount(0);
});

test("Bilibili bangumi switches by official episode ID, not the preceding video's sources", async ({
  page,
}) => {
  await page.goto("/zh/reader-episodes-test?bangumi");
  await expect(page.locator("iframe")).toHaveAttribute("src", /episodeId=12/);
  await page.getByRole("combobox", { name: "选集" }).selectOption("2");
  await expect(page.locator("iframe")).toHaveAttribute("src", /episodeId=13/);
});

test("a playlist-only page uses the official playlist and can select a saved video", async ({
  page,
}) => {
  await page.goto("/zh/reader-episodes-test?playlist-only");
  await expect(page.locator("iframe")).toHaveAttribute(
    "src",
    /embed\/videoseries\?list=PLtest/,
  );
  await page.getByRole("combobox", { name: "选集" }).selectOption("2");
  await expect(page.locator("iframe")).toHaveAttribute(
    "src",
    /embed\/ZYXwvut9876/,
  );
});
