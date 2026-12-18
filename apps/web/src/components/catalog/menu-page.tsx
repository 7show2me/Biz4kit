import { useQuery } from "@tanstack/react-query";
import { Printer } from "lucide-react";

import { groupByCategory, moqLabel } from "@/lib/catalog";
import type { CatalogApi } from "@/lib/catalog-api";
import { inr } from "@/lib/pay";

// The PDF menu: a clean, print-ready page of the same items in the same order. "Save as PDF"
// opens the browser's print dialog, where the owner picks "Save as PDF". No Biz4Kit footer
// (D89 names the footer on catalog pages only).
export function MenuPage({ api, slug }: { api: CatalogApi; slug: string }) {
  const page = useQuery({
    queryFn: () => api.get({ slug }),
    queryKey: ["catalog", "public", slug],
    retry: false,
  });
  if (page.isPending) {
    return <p className="p-6 text-center">Loading…</p>;
  }
  if (page.error) {
    return <p className="p-6 text-center">This menu link is not valid.</p>;
  }
  const { business, items } = page.data;
  const groups = groupByCategory(items);
  const contact = [business.address, business.city, business.phone]
    .filter(Boolean)
    .join(" · ");
  return (
    <div className="mx-auto max-w-2xl bg-white p-6 text-black">
      <div className="mb-4 flex items-center print:hidden">
        <button
          className="min-h-touch ml-auto inline-flex items-center gap-2 rounded-sm border border-black px-4"
          onClick={() => window.print()}
          type="button"
        >
          <Printer className="size-icon" />
          Save as PDF
        </button>
      </div>
      <h1 className="text-display-lg font-bold">{business.name}</h1>
      {contact ? <p className="mt-1">{contact}</p> : null}
      {groups.map((g) => (
        <section className="mt-6 break-inside-avoid" key={g.category ?? "none"}>
          {g.category ? (
            <h2 className="border-b border-black pb-1 text-lg font-semibold">
              {g.category}
            </h2>
          ) : null}
          <ul>
            {g.items.map((item) => {
              const moq = moqLabel(item.moq, item.unit);
              return (
                <li
                  className="flex gap-4 border-b border-black/20 py-2"
                  key={item.id}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{item.name}</span>
                    {item.description ? (
                      <span className="block text-sm">{item.description}</span>
                    ) : null}
                    {moq ? <span className="block text-sm">{moq}</span> : null}
                  </span>
                  <span className="font-mono">
                    {item.pricePaise === null
                      ? "Request a quote"
                      : inr(item.pricePaise)}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
