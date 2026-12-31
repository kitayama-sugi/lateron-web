import { expect, test } from "bun:test";
import {
  authCompletionDestination,
  authSearch,
} from "../src/features/auth/destination";
import {
  checkoutLink,
  catalogProducts,
} from "../src/features/account/checkout";

test("登录、注册和密码重置只保留当前任务的目标", () => {
  const destination = (raw: Record<string, unknown>) =>
    authCompletionDestination(authSearch(raw));
  expect(
    destination({
      next: "//other.example",
      redirect: "https://other.example",
      read: "article",
    }),
  ).toEqual({ to: "/", search: { read: "article" } });
  expect(destination({ next: "account" })).toEqual({ to: "/account" });
  expect(
    destination({
      next: "checkout",
      plan: "credits",
      pack: "medium",
      price: "0",
      checkoutUrl: "//other.example",
    }),
  ).toEqual({ to: "/checkout", search: { plan: "credits", pack: "medium" } });
  expect(destination({ next: "checkout", plan: "pro", pack: "large" })).toEqual(
    { to: "/checkout", search: { plan: "pro" } },
  );
  expect(
    destination({ next: "checkout", plan: "credits", pack: "unknown" }),
  ).toEqual({ to: "/checkout", search: { plan: "credits" } });
  expect(
    destination({ extensionCode: "A".repeat(32), next: "checkout" }).to,
  ).toBe("/extension-authorize");
});

test("a whiteboard deep link survives sign-in only with a valid library entry", () => {
  const destination = (raw: Record<string, unknown>) =>
    authCompletionDestination(authSearch(raw));
  expect(destination({ read: "a", view: "whiteboard" })).toEqual({
    to: "/",
    search: { read: "a", view: "whiteboard" },
  });
  expect(destination({ read: "v", view: "reader" })).toEqual({
    to: "/",
    search: { read: "v", view: "reader" },
  });
  expect(destination({ view: "whiteboard" })).toEqual({ to: "/", search: {} });
  expect(destination({ read: "a", view: "anything" })).toEqual({
    to: "/",
    search: { read: "a" },
  });
  expect(
    destination({ next: "account", read: "a", view: "whiteboard" }),
  ).toEqual({ to: "/account" });
});

test("只接受已配置的 HTTPS 或站内购买链接，缺省不发起购买", () => {
  for (const url of [
    "javascript:void(0)",
    "http://example.org/",
    "//example.org/",
    "/\\example.org/",
    "https://user:pass@example.org/",
    "/zh/checkout?plan=pro",
  ])
    expect(checkoutLink(url)).toBeUndefined();
  expect(checkoutLink("/pay")).toBe("/pay");
  const plans = catalogProducts({
    packs: {
      small: { price: "¥9", checkoutUrl: "https://pay.example.org/small" },
    },
  });
  expect(plans[0].href).toBeUndefined();
  expect(plans[1].href).toBe("https://pay.example.org/small");
  expect(plans[1].price).toContain("¥9");
});
