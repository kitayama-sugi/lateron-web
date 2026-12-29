import { expect, test } from "@playwright/test";

test.beforeEach(async ({ context, page }) => {
  await context.route("**/*", route => new URL(route.request().url()).origin === "http://127.0.0.1:4179" ? route.continue() : route.abort());
  await page.goto("/zh/reader-episodes-test");
  await expect.poll(() => page.locator("video").evaluate(v => (v as HTMLVideoElement).currentTime)).toBeGreaterThan(0.2);
});

test("episode menu loads only the selected episode, replaces subtitles/audio and restores each position", async ({ page }) => {
  await page.locator("video").evaluate(v => { (v as HTMLVideoElement).currentTime = 3; });
  await page.getByRole("button", { name: "下一集", exact: true }).click();
  await expect(page.getByRole("combobox", { name: "选集" })).toHaveValue("ZYXwvut9876:2");
  await expect(page.locator("video")).toHaveCount(1);
  await expect.poll(() => page.locator("video").evaluate(v => (v as HTMLVideoElement).currentSrc)).toContain("/video.mp4");
  await expect.poll(() => page.locator("audio").evaluate(v => (v as HTMLAudioElement).paused)).toBe(false);
  await page.locator(".art-control-setting").click();
  await page.locator('.art-setting-item[data-name="reader-subtitles"]').click();
  await page.getByText("English", { exact: true }).click();
  await expect.poll(() => page.locator("video").evaluate(v => {
    const track = Array.from((v as HTMLVideoElement).textTracks).find(track => track.kind === "subtitles");
    return (track?.cues?.[0] as VTTCue | undefined)?.text;
  })).toBe("Second episode subtitle");
  await page.locator("video").evaluate(v => { (v as HTMLVideoElement).currentTime = 5; });
  await page.waitForFunction(() => document.querySelector("video")!.currentTime >= 5.1);
  await page.getByRole("button", { name: "上一集", exact: true }).click();
  await expect(page.getByRole("combobox", { name: "选集" })).toHaveValue("abcDEF12345:1");
  await expect.poll(() => page.locator("video").evaluate(v => (v as HTMLVideoElement).currentTime)).toBeGreaterThan(3);
  await expect(page.locator("audio")).toHaveCount(0);
  expect(await page.locator("video").evaluate(v => Array.from((v as HTMLVideoElement).textTracks).some(track => track.kind === "subtitles"))).toBe(false);
  await page.getByRole("button", { name: "下一集", exact: true }).click();
  await expect(page.getByRole("combobox", { name: "选集" })).toHaveValue("ZYXwvut9876:2");
  await expect.poll(() => page.locator("video").evaluate(v => (v as HTMLVideoElement).currentTime)).toBeGreaterThan(5);
  expect(await page.evaluate(() => (window as unknown as { episodeRequests: string[] }).episodeRequests)).toEqual(["ZYXwvut9876:2"]);
});

test("a real 403, wrong episode or expired URL never replaces the working episode", async ({ page }) => {
  const menu = page.getByRole("combobox", { name: "选集" });
  for (const id of ["blocked0001:3", "mismatch001:4", "expired0001:5"]) {
    await menu.selectOption(id);
    await expect(page.getByRole("status")).toContainText("已保留当前播放内容");
    await expect(menu).toHaveValue("abcDEF12345:1");
    await expect(page.locator("video")).toHaveCount(1);
    await expect.poll(() => page.locator("video").evaluate(v => (v as HTMLVideoElement).currentSrc)).toContain("/full.mp4");
    expect(await page.locator("video").evaluate(v => (v as HTMLVideoElement).paused)).toBe(false);
  }
  await expect(menu.locator('option[value="private0001:6"]')).toBeDisabled();
});

test("a playlist-only page starts no media request until an episode is selected", async ({ page }) => {
  const mediaRequests: string[] = [];
  page.on("request", request => { if (/\.(?:mp4|m4a)(?:\?|$)/.test(request.url())) mediaRequests.push(request.url()); });
  await page.goto("/zh/reader-episodes-test?playlist-only");
  await expect(page.getByRole("combobox", { name: "选集" })).toHaveValue("");
  expect(mediaRequests).toEqual([]);
  await page.getByRole("combobox", { name: "选集" }).selectOption("ZYXwvut9876:2");
  await expect(page.getByRole("combobox", { name: "选集" })).toHaveValue("ZYXwvut9876:2");
  await expect(page.locator("video")).toHaveCount(1);
  await expect.poll(() => page.locator("video").evaluate(v => (v as HTMLVideoElement).currentTime)).toBeGreaterThan(0.2);
  expect(await page.evaluate(() => (window as unknown as { episodeRequests: string[] }).episodeRequests)).toEqual(["ZYXwvut9876:2"]);
});
