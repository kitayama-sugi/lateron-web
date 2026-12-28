import { apiRequest } from "../../lib/api";
import type { Checkout } from "../auth/destination";
import * as m from "../../paraglide/messages.js";

type Product = { price?: string; points?: string; checkoutUrl?: string };
type Catalog = {
  pro?: Product;
  packs?: Partial<Record<NonNullable<Checkout["pack"]>, Product>>;
};

export async function getCatalog(signal: AbortSignal) {
  const { body } = await apiRequest<{ data: Catalog }>("/api/v1/pricing", {
    signal,
  });
  if (!body?.data || typeof body.data !== "object")
    throw new Error("Invalid catalog");
  return body.data;
}

// Only links from the server catalog are eligible. Relative links belong to
// the Web App, where an operator can also host a checkout integration.
export function checkoutLink(value: unknown): string | undefined {
  if (typeof value !== "string" || /[\s\\\p{Cc}]/u.test(value)) return;
  if (
    !/^(?:\/(?!\/)|https:\/\/[^/])/i.test(value) ||
    !URL.canParse(value, "https://app.lateron.app")
  )
    return;
  const url = new URL(value, "https://app.lateron.app");
  if (url.username || url.password) return;
  if (
    url.origin === "https://app.lateron.app" &&
    /^\/(?:zh\/|en\/)?checkout\/?$/.test(url.pathname)
  )
    return;
  return value;
}

export function catalogProducts(catalog: Catalog) {
  const packs = [
    ["small", m.pricing_pack_small_name(), m.pricing_pack_small_points(), "¥6"],
    [
      "medium",
      m.pricing_pack_medium_name(),
      m.pricing_pack_medium_points(),
      "¥18",
    ],
    [
      "large",
      m.pricing_pack_large_name(),
      m.pricing_pack_large_points(),
      "¥48",
    ],
  ] as const;
  return [
    {
      search: { plan: "pro" } as const,
      name: "Lateron Pro",
      price: `${catalog.pro?.price ?? "¥48"} ${m.pricing_pro_unit()}`,
      href: checkoutLink(catalog.pro?.checkoutUrl),
    },
    ...packs.map(([pack, name, points, price]) => {
      const item = catalog.packs?.[pack];
      return {
        search: { plan: "credits", pack } as const,
        name: `${m.pricing_packs_title()} · ${name}`,
        price: `${item?.price ?? price} · ${item?.points ?? points}`,
        href: checkoutLink(item?.checkoutUrl),
      };
    }),
  ];
}
