import { Button } from "@Biz4kit/ui/components/button";
import { Empty, EmptyHeader, EmptyTitle } from "@Biz4kit/ui/components/empty";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  Archive,
  ArchiveRestore,
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  GripVertical,
  Image,
  Plus,
} from "lucide-react";
import { useState } from "react";

import { moqLabel, nudge } from "@/lib/catalog";
import { loopClient, loopKeys } from "@/lib/sale-loop-api";
import type { Item } from "@/lib/sale-loop-api";

import { ImportLink, SharePanel, ShareToggle, YourPage } from "./catalog-share";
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

interface RowProps {
  canEdit: boolean;
  dragging: boolean;
  item: Item;
  onDragEnd: () => void;
  onDragStart: () => void;
  onDrop: () => void;
  onMove: (by: -1 | 1) => void;
  onToggle: () => void;
  orderable: boolean;
  slug: string;
}

function Row({
  canEdit,
  dragging,
  item,
  onDragEnd,
  onDragStart,
  onDrop,
  onMove,
  onToggle,
  orderable,
  slug,
}: RowProps) {
  const [photo] = item.photoUrls;
  const moq = moqLabel(item.moq, item.unit);
  return (
    // The arrow buttons are the keyboard way to reorder; dragging is the pointer shortcut.
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <li
      className={`hover:bg-muted min-h-row flex items-center gap-2 px-3 py-2 ${dragging ? "opacity-50" : ""}`}
      draggable={orderable}
      onDragEnd={onDragEnd}
      onDragOver={(e) => {
        if (orderable) {
          e.preventDefault();
        }
      }}
      onDragStart={onDragStart}
      onDrop={(e) => {
        e.preventDefault();
        onDrop();
      }}
    >
      {orderable ? (
        <span aria-hidden className="text-muted-foreground cursor-grab">
          <GripVertical className="size-icon-sm" />
        </span>
      ) : null}
      <Link
        className="flex min-w-0 flex-1 items-center gap-2"
        params={{ id: item.id, slug }}
        to="/w/$slug/catalog/$id"
      >
        <span className="size-control-sm bg-muted flex shrink-0 items-center justify-center overflow-hidden rounded-xs">
          {photo ? (
            <img alt="" className="size-full object-cover" src={photo} />
          ) : (
            <Image className="size-icon-sm text-muted-foreground" />
          )}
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
              moq,
              item.gstRate === null ? "" : `GST ${item.gstRate}%`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
          <OnCatalog item={item} />
        </span>
        <Money paise={item.pricePaise} />
      </Link>
      {canEdit ? (
        <span className="flex shrink-0 gap-1">
          {orderable ? (
            <>
              <Button
                aria-label={`Move ${item.name} up`}
                onClick={() => onMove(-1)}
                size="icon-sm"
                variant="ghost"
              >
                <ArrowUp />
              </Button>
              <Button
                aria-label={`Move ${item.name} down`}
                onClick={() => onMove(1)}
                size="icon-sm"
                variant="ghost"
              >
                <ArrowDown />
              </Button>
            </>
          ) : null}
          <Button
            aria-label={
              item.active
                ? `Hide ${item.name} from catalog`
                : `Show ${item.name} on catalog`
            }
            onClick={onToggle}
            size="icon-sm"
            variant="ghost"
          >
            {item.active ? <Archive /> : <ArchiveRestore />}
          </Button>
        </span>
      ) : null}
    </li>
  );
}

export function CatalogList({ slug }: { slug: string }) {
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState("All");
  const [sharing, setSharing] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const items = useQuery({
    queryFn: () => loopClient.catalog.list({ slug }),
    queryKey: loopKeys.catalog(slug),
  });
  const info = useQuery({
    queryFn: () => loopClient.catalog.info({ slug }),
    queryKey: loopKeys.catalogInfo(slug),
  });
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: loopKeys.catalog(slug) });
  const toggle = useMutation({
    mutationFn: (input: { field: "active" | "showPrice"; id: string }) =>
      loopClient.catalog.toggle({ ...input, slug }),
    onSuccess: refresh,
  });
  const reorder = useMutation({
    mutationFn: (ids: string[]) => loopClient.catalog.reorder({ ids, slug }),
    // Show the new order at once; the refresh that follows confirms it.
    onMutate: (ids) => {
      queryClient.setQueryData<Item[]>(loopKeys.catalog(slug), (old) =>
        old ? ids.flatMap((id) => old.filter((i) => i.id === id)) : old
      );
    },
    onSettled: refresh,
  });

  const all = items.data ?? [];
  const categories = [
    ...new Set(all.flatMap((i) => (i.category ? [i.category] : []))),
  ];
  const shown =
    filter === "All" ? all : all.filter((i) => i.category === filter);
  const canEdit = info.data?.canEdit ?? false;
  const orderable = canEdit && filter === "All";
  const allIds = all.map((i) => i.id);

  const dropOn = (targetId: string) => {
    if (!dragId || dragId === targetId) {
      return;
    }
    const rest = allIds.filter((id) => id !== dragId);
    rest.splice(rest.indexOf(targetId), 0, dragId);
    reorder.mutate(rest);
    setDragId(null);
  };

  return (
    <Page label="Catalog">
      <YourPage slug={slug} />
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-title font-semibold">Items</h2>
        {items.data ? (
          <span className="text-caption text-muted-foreground">
            {items.data.length}
          </span>
        ) : null}
        <div className="ml-auto flex flex-wrap gap-2">
          <ShareToggle onClick={() => setSharing((s) => !s)} open={sharing} />
          {canEdit ? <ImportLink slug={slug} /> : null}
          {canEdit ? (
            <Button
              render={
                <Link params={{ id: "new", slug }} to="/w/$slug/catalog/$id" />
              }
            >
              <Plus />
              Add item
            </Button>
          ) : null}
        </div>
      </div>
      {sharing ? <SharePanel slug={slug} /> : null}
      {categories.length > 0 ? (
        <div className="flex flex-wrap gap-2" role="tablist">
          {["All", ...categories].map((c) => (
            <Button
              aria-selected={c === filter}
              key={c}
              onClick={() => setFilter(c)}
              role="tab"
              size="sm"
              variant={c === filter ? "default" : "outline"}
            >
              {c}
            </Button>
          ))}
        </div>
      ) : null}
      {items.isPending ? <Loading /> : null}
      {items.error ? <ErrorLine error={items.error} /> : null}
      {toggle.error ? <ErrorLine error={toggle.error} /> : null}
      {reorder.error ? <ErrorLine error={reorder.error} /> : null}
      {items.data?.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>No items yet</EmptyTitle>
          </EmptyHeader>
        </Empty>
      ) : null}
      {shown.length > 0 ? (
        <ul className="rounded-control border-border divide-border divide-y border">
          {shown.map((item) => (
            <Row
              canEdit={canEdit}
              dragging={dragId === item.id}
              item={item}
              key={item.id}
              onDragEnd={() => setDragId(null)}
              onDragStart={() => setDragId(item.id)}
              onDrop={() => dropOn(item.id)}
              onMove={(by) => reorder.mutate(nudge(allIds, item.id, by))}
              onToggle={() => toggle.mutate({ field: "active", id: item.id })}
              orderable={orderable}
              slug={slug}
            />
          ))}
        </ul>
      ) : null}
      <p className="text-caption text-muted-foreground">
        Click a row to edit the item.
        {orderable
          ? " Drag a row, or use the arrows, to change the order of your page."
          : ""}
      </p>
    </Page>
  );
}
