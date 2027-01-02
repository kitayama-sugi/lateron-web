import { expect, test } from "@playwright/test";

test.beforeEach(async ({ context, page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin === "http://127.0.0.1:4179") return route.continue();
    if (["www.youtube.com", "player.bilibili.com"].includes(url.hostname)) {
      return route.fulfill({
        contentType: "text/html",
        body: "<!doctype html><title>Official player fixture</title>",
      });
    }
    return route.abort();
  });
});

for (const platform of ["youtube", "bilibili"]) {
  test(`${platform} keeps its official iframe when floating and does not scroll on replay`, async ({
    page,
  }) => {
    const requests: string[] = [];
    page.on("request", (request) => {
      if (
        ["www.youtube.com", "player.bilibili.com"].includes(
          new URL(request.url()).hostname,
        )
      )
        requests.push(request.url());
    });
    await page.goto(
      `/zh/study-player-dock-test${platform === "bilibili" ? "?bilibili" : ""}`,
    );
    const dock = page.locator(".study-player-dock");
    await expect(page.locator("iframe")).toHaveCount(1);
    await expect(dock).toHaveAttribute("data-floating", "false");
    const frame = await page.locator("iframe").elementHandle();
    await page.locator(".fixture-scroll").evaluate((root) => {
      root.scrollTop = 700;
    });
    await expect(dock).toHaveAttribute("data-floating", "true");
    expect(
      await page
        .locator("iframe")
        .evaluate((current, original) => current === original, frame),
    ).toBe(true);
    expect(requests).toHaveLength(1);
    const before = await page
      .locator(".fixture-scroll")
      .evaluate((root) => root.scrollTop);
    await page.getByRole("button", { name: "Seek saved cue" }).click();
    await expect(page.locator("iframe")).toHaveAttribute(
      "src",
      platform === "youtube" ? /start=6/ : /t=6/,
    );
    expect(
      await page.locator(".fixture-scroll").evaluate((root) => root.scrollTop),
    ).toBe(before);
    await expect(dock).toHaveAttribute("data-floating", "true");
    const replayFrame = await page.locator("iframe").elementHandle();
    await page.getByRole("button", { name: "返回播放器", exact: true }).click();
    await expect(dock).toHaveAttribute("data-floating", "false");
    expect(
      await page
        .locator("iframe")
        .evaluate((current, original) => current === original, replayFrame),
    ).toBe(true);
    await expect(page.locator("video, audio")).toHaveCount(0);
  });
}
