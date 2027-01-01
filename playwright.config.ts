import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  workers: 1,
  use: { baseURL: "http://127.0.0.1:4179", channel: "chromium", headless: true, locale: "zh-CN",
    launchOptions: { executablePath: process.env.CHROME_BIN, args: ["--autoplay-policy=no-user-gesture-required"] } },
  webServer: { command: "bun scripts/reader-video-test-server.ts", url: "http://127.0.0.1:4179/reader-video-test",
    reuseExistingServer: false },
});
