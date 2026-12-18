import { useQuery } from "@tanstack/react-query";
import { Image, Search } from "lucide-react";
import { useState } from "react";
import type { ReactNode } from "react";

import { groupByCategory, moqLabel } from "@/lib/catalog";
import type { CatalogApi, PublicCatalog, PublicItem } from "@/lib/catalog-api";
import { bizTheme, inr } from "@/lib/pay";

// Customer catalog page (screen p-catalog, design/app/js/screens/portal.js catalogPage). White
// label: the business's own name and colours. "Made with Biz4Kit" shows here (D89).

const card =
  "rounded-card border border-customer-border bg-customer-surface overflow-hidden";

export const matches = (item: PublicItem, query: string) => {
  const q = query.trim().toLowerCase();
  return (
    !q ||
    item.name.toLowerCase().includes(q) ||
    (item.description ?? "").toLowerCase().includes(q)
  );
};

function Frame({
  children,
  data,
}: {
  children: ReactNode;
  data: PublicCatalog | null;
}) {
  const biz = data?.business;
  return (
    <div
      className="font-customer bg-customer-page text-customer-text flex min-h-svh flex-col"
      // oxlint-disable-next-line shadcn/no-inline-styles -- only the --biz* custom properties (D34)
      style={bizTheme(biz?.brand ?? null)}
    >
      {biz ? (
        <header className="bg-customer-page border-customer-border sticky top-0 z-10 border-b">
          <div className="h-header mx-auto flex max-w-5xl items-center gap-3 px-4">
            {biz.brand?.logo ? (
              <img alt={biz.name} className="h-6 w-auto" src={biz.brand.logo} />
            ) : (
              <span className="text-title font-bold">{biz.name}</span>
            )}
          </div>
        </header>
      ) : null}
      <main className="flex-1">{children}</main>
      <p className="text-caption text-customer-muted py-6 text-center">
        Made with Biz4Kit
      </p>
    </div>
  );
}

function ItemCard({ item }: { item: PublicItem }) {
  const [photo] = item.photos;
  const moq = moqLabel(item.moq, item.unit);
  return (
    <div className={`${card} flex`} data-item={item.id}>
      <span className="bg-customer-page flex w-24 shrink-0 items-center justify-center">
        {photo ? (
          <img alt={item.name} className="size-full object-cover" src={photo} />
        ) : (
          <Image className="text-customer-muted" />
        )}
      </span>
      <div className="min-w-0 flex-1 p-3">
        <p className="font-semibold">{item.name}</p>
        {item.description ? (
          <p className="text-caption text-customer-muted">{item.description}</p>
        ) : null}
        {moq ? (
          <p className="text-caption text-customer-muted" data-moq>
            {moq}
          </p>
        ) : null}
        <p className="mt-2">
          {item.pricePaise === null ? (
            <a
              className="text-caption text-customer-muted underline"
              href="/request"
            >
              Request a quote
            </a>
          ) : (
            <span className="font-mono" data-price>
              {inr(item.pricePaise)}
            </span>
          )}
        </p>
      </div>
    </div>
  );
}

export function PublicCatalogPage({
  api,
  slug,
}: {
  api: CatalogApi;
  slug: string;
}) {
  const [category, setCategory] = useState("All");
  const [query, setQuery] = useState("");
  const page = useQuery({
    queryFn: () => api.get({ slug }),
    queryKey: ["catalog", "public", slug],
    retry: false,
  });
  if (page.isPending) {
    return (
      <Frame data={null}>
        <p className="text-customer-muted p-6 text-center">Loading…</p>
      </Frame>
    );
  }
  if (page.error) {
    return (
      <Frame data={null}>
        <div className="mx-auto max-w-md px-6 py-16 text-center">
          <h1 className="text-heading font-bold">Page not found</h1>
          <p className="text-customer-muted mt-2">
            This catalog link is not valid.
          </p>
        </div>
      </Frame>
    );
  }
  const { data } = page;
  const shown = data.items.filter(
    (i) => (category === "All" || i.category === category) && matches(i, query)
  );
  const groups = groupByCategory(shown);
  const where = [data.business.address, data.business.city]
    .filter(Boolean)
    .join(" · ");
  return (
    <Frame data={data}>
      <div className="mx-auto max-w-5xl px-4 py-5">
        <h1 className="text-heading font-bold">{data.business.name}</h1>
        {where ? <p className="text-customer-muted mt-1">{where}</p> : null}
        <label className="border-customer-border bg-customer-surface text-customer-muted min-h-touch mt-4 flex items-center gap-2 rounded-sm border px-3">
          <Search className="size-icon" />
          <input
            aria-label="Search the catalog"
            className="text-customer-text min-w-0 flex-1 bg-transparent outline-none"
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search"
            type="search"
            value={query}
          />
        </label>
        {data.categories.length > 0 ? (
          <div className="mt-3 flex gap-2 overflow-x-auto" role="tablist">
            {["All", ...data.categories].map((c) => (
              <button
                aria-selected={c === category}
                className={`min-h-touch shrink-0 rounded-sm px-3 ${c === category ? "bg-biz text-biz-foreground" : "bg-customer-surface border-customer-border border"}`}
                key={c}
                onClick={() => setCategory(c)}
                role="tab"
                type="button"
              >
                {c}
              </button>
            ))}
          </div>
        ) : null}
        {groups.length === 0 ? (
          <p className="text-customer-muted mt-6 text-center">
            {data.items.length === 0
              ? "This catalog has no items yet."
              : "No items match."}
          </p>
        ) : (
          groups.map((g) => (
            <section
              className="mt-4"
              data-cat={g.category ?? ""}
              key={g.category ?? "none"}
            >
              {g.category && category === "All" ? (
                <h2 className="font-semibold">{g.category}</h2>
              ) : null}
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {g.items.map((item) => (
                  <ItemCard item={item} key={item.id} />
                ))}
              </div>
            </section>
          ))
        )}
      </div>
    </Frame>
  );
}
