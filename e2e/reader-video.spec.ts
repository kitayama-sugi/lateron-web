import { expect, test, type Page } from "@playwright/test";

async function selectFormat(page: Page, label: string) {
  const choice = page.getByText(label, { exact: true });
  const menu = page.locator('.art-setting-item[data-name="reader-format"]');
  if (!await choice.isVisible() && !await menu.isVisible()) await page.locator(".art-control-setting").click();
  if (!await choice.isVisible()) await menu.click();
  await choice.click();
}

test.beforeEach(async ({ context, page }) => {
  await context.route("**/*", route => new URL(route.request().url()).origin === "http://127.0.0.1:4179"
    ? route.continue() : route.abort());
  await page.goto("/zh/reader-video-test");
  await expect.poll(() => page.locator("video").evaluate(v => (v as HTMLVideoElement).currentTime)).toBeGreaterThan(0.2);
});

test("switches to a split format with delayed audio, preserving position, rate and synchronized audio", async ({ page }) => {
  await page.locator("video").evaluate(v => {
    const video = v as HTMLVideoElement;
    video.currentTime = 2; video.playbackRate = 1.25; video.muted = false; video.volume = 0.4;
  });
  await selectFormat(page, "1080p");
  await expect.poll(() => page.locator("video").evaluate(v => (v as HTMLVideoElement).currentSrc)).toContain("/video.mp4");
  await expect.poll(() => page.locator("video").evaluate(v => (v as HTMLVideoElement).currentTime)).toBeGreaterThan(2.4);
  await expect.poll(() => page.locator("audio").evaluate(v => (v as HTMLAudioElement).paused)).toBe(false);
  const state = await page.evaluate(() => {
    const video = document.querySelector("video")!;
    const audio = document.querySelector("audio")!;
    return { rate: video.playbackRate, audioRate: audio.playbackRate, audioMuted: audio.muted,
      volume: audio.volume, drift: Math.abs(video.currentTime - audio.currentTime), frames: video.getVideoPlaybackQuality().totalVideoFrames };
  });
  expect(state.rate).toBe(1.25); expect(state.audioRate).toBe(1.25);
  expect(state.audioMuted).toBe(false); expect(state.volume).toBe(0.4);
  expect(state.drift).toBeLessThan(0.35); expect(state.frames).toBeGreaterThan(0);
  await page.locator("video").evaluate(v => { (v as HTMLVideoElement).currentTime = 6; });
  await expect.poll(() => page.locator("audio").evaluate(v => (v as HTMLAudioElement).currentTime)).toBeGreaterThan(5.8);
});

test("a rejected format uses only its two video URLs and restores the working format, not 265 audio combinations", async ({ page }) => {
  const rejected: string[] = [];
  const unused: string[] = [];
  page.on("request", request => {
    if (request.url().includes("/blocked")) rejected.push(request.url());
    if (request.url().includes("/unused-audio")) unused.push(request.url());
  });
  await selectFormat(page, "720p");
  await expect(page.getByRole("status")).toContainText("已返回上一个可播放格式");
  await expect.poll(() => page.locator("video").evaluate(v => (v as HTMLVideoElement).currentSrc)).toContain("/full.mp4");
  await expect.poll(() => page.locator("video").evaluate(v => (v as HTMLVideoElement).paused)).toBe(false);
  expect(rejected.map(url => new URL(url).pathname)).toEqual(["/blocked.mp4", "/blocked-backup.mp4"]);
  expect(unused).toEqual([]);
  await selectFormat(page, "720p");
  await expect(page.getByRole("status")).toContainText("此格式暂时无法播放");
  expect(rejected).toHaveLength(2);
  await expect(page.locator(".art-setting-item.art-current")).toContainText("360p");
});

test("a manually paused player stays paused after switching formats", async ({ page }) => {
  await page.locator("video").evaluate(v => (v as HTMLVideoElement).pause());
  await selectFormat(page, "1080p");
  await expect.poll(() => page.locator("video").evaluate(v => (v as HTMLVideoElement).readyState)).toBeGreaterThan(0);
  expect(await page.locator("video").evaluate(v => (v as HTMLVideoElement).paused)).toBe(true);
  expect(await page.locator("audio").evaluate(v => (v as HTMLAudioElement).paused)).toBe(true);
});

test("denied saved formats show their reason and are not offered as playable menu options", async ({ page }) => {
  await page.getByText("未通过访问验证的格式", { exact: true }).click();
  await expect(page.getByText("2160p: 媒体地址被服务器拒绝访问，请重新采集。", { exact: true })).toBeVisible();
  await page.locator(".art-control-setting").click();
  await page.locator('.art-setting-item[data-name="reader-format"]').click();
  const panel = page.locator(".art-setting-panel.art-current");
  await expect(panel.getByText("1080p", { exact: true })).toHaveCount(1);
  await expect(panel.getByText("1080p60", { exact: true })).toHaveCount(1);
  await expect(panel).not.toContainText(/2160p|avc1|vp9/);
});
