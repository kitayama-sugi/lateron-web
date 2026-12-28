import { expect, test } from "bun:test";
import { resolveWebsiteOrigin } from "../src/lib/site-origin";

test("website links support the test deployment without changing production defaults", () => {
  expect(resolveWebsiteOrigin(undefined)).toBe("https://lateron.app");
  expect(resolveWebsiteOrigin(undefined, true)).toBe("http://localhost:3000");
  expect(resolveWebsiteOrigin("https://whispera.ink/")).toBe(
    "https://whispera.ink",
  );
  expect(resolveWebsiteOrigin("http://127.0.0.1:3000", true)).toBe(
    "http://127.0.0.1:3000",
  );
});

test("website links reject non-origin values and insecure production origins", () => {
  for (const value of [
    "",
    "https://user:pw@example.test",
    "https://example.test/path",
    "https://example.test?",
    "https://example.test#",
    "https://example.test\\path",
    "http://whispera.ink",
    "http://localhost:3000",
    " https://example.test",
  ]) {
    expect(() => resolveWebsiteOrigin(value)).toThrow();
  }
});
