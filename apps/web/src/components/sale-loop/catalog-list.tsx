import { Button } from "@Biz4kit/ui/components/button";
import { Empty, EmptyHeader, EmptyTitle } from "@Biz4kit/ui/components/empty";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Archive, Eye, EyeOff, Image, Plus } from "lucide-react";

import { loopClient, loopKeys } from "@/lib/sale-loop-api";
import type { Item } from "@/lib/sale-loop-api";

import { ErrorLine, Loading, Money, Page } from "./parts";

// "Price shown" / "Request a quote" / "Hidden", as the On catalog column (catalog.js).
function OnCatalog({ item }: { item: Item }) {
  if (!item.active) {
    return (
      <span className="text-caption text-muted-foreground inline-flex items-center gap-1">
        <Archive className="size-icon-sm" />
        Hidden
      </span>
    );
  }
  const Icon = item.showPrice ? Eye : EyeOff;
  return (
    <span className="text-caption text-muted-foreground inline-flex items-center gap-1">
      <Icon className="size-icon-sm" />
      {item.showPrice ? "Price shown" : "Request a quote"}
    </span>
  );
}

export function CatalogList({ slug }: { slug: string }) {
  const items = useQuery({
    queryFn: () => loopClient.catalog.list({ slug }),
    queryKey: loopKeys.catalog(slug),
  });
  return (
    <Page label="Catalog">
      <div className="flex items-center gap-2">
        <h2 className="text-title font-semibold">Items</h2>
        {items.data ? (
          <span className="text-caption text-muted-foreground">
            {items.data.length}
          </span>
        ) : null}
        <Button
          className="ml-auto"
          render={
            <Link params={{ id: "new", slug }} to="/w/$slug/catalog/$id" />
          }
        >
          <Plus />
          Add item
        </Button>
      </div>
      {items.isPending ? <Loading /> : null}
      {items.error ? <ErrorLine error={items.error} /> : null}
      {items.data?.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>No items yet</EmptyTitle>
          </EmptyHeader>
        </Empty>
      ) : null}
      {items.data?.length ? (
        <ul className="rounded-control border-border divide-border divide-y border">
          {items.data.map((item) => (
            <li key={item.id}>
              <Link
                className="hover:bg-muted min-h-row flex items-center gap-2 px-3 py-2"
                params={{ id: item.id, slug }}
                to="/w/$slug/catalog/$id"
              >
                <span className="size-control-sm bg-muted flex shrink-0 items-center justify-center rounded-xs">
                  <Image className="size-icon-sm text-muted-foreground" />
                </span>
                <span className="min-w-0 flex-1">
                  <span
                    className={`block truncate font-medium ${item.active ? "" : "text-muted-foreground line-through"}`}
                  >
                    {item.name}
                  </span>
                  <span className="text-caption text-muted-foreground block truncate">
                    {[
                      item.category,
                      item.unit ? `per ${item.unit}` : "",
                      item.gstRate === null ? "" : `GST ${item.gstRate}%`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                  <OnCatalog item={item} />
                </span>
                <Money paise={item.pricePaise} />
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="text-caption text-muted-foreground">
        Click a row to edit the item.
      </p>
    </Page>
  );
}
