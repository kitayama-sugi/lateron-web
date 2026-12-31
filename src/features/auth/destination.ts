import { validateExtensionCode } from "../extension-login/api";

export type Checkout = {
  plan?: "pro" | "credits";
  pack?: "small" | "medium" | "large";
};
export type LibrarySearch = {
  read?: string;
  view?: "whiteboard" | "reader";
};
export type AuthSearch = Checkout &
  LibrarySearch & {
    extensionCode?: string;
    next?: "account" | "checkout";
  };

export function checkoutSearch(search: Record<string, unknown>): Checkout {
  if (search.plan === "pro") return { plan: "pro" };
  if (search.plan !== "credits") return {};
  const { pack } = search;
  return pack === "small" || pack === "medium" || pack === "large"
    ? { plan: "credits", pack }
    : { plan: "credits" };
}

export function librarySearch({
  read,
  view,
}: Record<string, unknown>): LibrarySearch {
  if (typeof read !== "string" || !read.length || read.length > 128) return {};
  return view === "whiteboard" || view === "reader" ? { read, view } : { read };
}

// Only forward parameters belonging to one known route, never a supplied URL.
export function authSearch(search: Record<string, unknown>): AuthSearch {
  const extensionCode = validateExtensionCode(search.extensionCode);
  if (extensionCode) return { extensionCode };
  if (search.next === "checkout")
    return { next: "checkout", ...checkoutSearch(search) };
  if (search.next === "account") return { next: "account" };
  return librarySearch(search);
}

export function authCompletionDestination(search: AuthSearch) {
  const { extensionCode, next } = authSearch(search);
  if (extensionCode)
    return {
      to: "/extension-authorize",
      search: { user_code: extensionCode },
    } as const;
  if (next === "checkout")
    return { to: "/checkout", search: checkoutSearch(search) } as const;
  if (next === "account") return { to: "/account" } as const;
  return { to: "/", search: librarySearch(search) } as const;
}
