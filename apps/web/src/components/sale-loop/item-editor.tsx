import { Button } from "@Biz4kit/ui/components/button";
import { Checkbox } from "@Biz4kit/ui/components/checkbox";
import { Label } from "@Biz4kit/ui/components/label";
import { Textarea } from "@Biz4kit/ui/components/textarea";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { Check } from "lucide-react";
import { useState } from "react";
import type { FormEvent } from "react";

import { paiseToRupees, rupeesToPaise } from "@/lib/money";
import { loopClient, loopKeys } from "@/lib/sale-loop-api";
import type { Item, ItemInput } from "@/lib/sale-loop-api";

import { ErrorLine, Field, Loading, Page, SELECT } from "./parts";

// GST rates offered are the ones already used in the catalog (catalog.js gstRates):
// nothing is assumed about which rates apply.
export const gstRatesOf = (items: Item[], current: number | null) =>
  [
    ...new Set(
      [...items.map((i) => i.gstRate), current].filter(
        (g): g is number => g !== null
      )
    ),
  ].toSorted((a, b) => a - b);

const unique = (values: string[]) =>
  [...new Set(values.filter(Boolean))].toSorted();

interface Draft {
  category: string;
  description: string;
  gst: string;
  hsn: string;
  name: string;
  price: string;
  showPrice: boolean;
  unit: string;
}

const draftOf = (item: Item | undefined): Draft => ({
  category: item?.category ?? "",
  description: item?.description ?? "",
  gst: item === undefined || item.gstRate === null ? "" : String(item.gstRate),
  hsn: item?.hsn ?? "",
  name: item?.name ?? "",
  price: item ? paiseToRupees(item.pricePaise) : "",
  showPrice: item?.showPrice ?? true,
  unit: item?.unit ?? "",
});

function ItemForm({
  item,
  items,
  slug,
}: {
  item: Item | undefined;
  items: Item[];
  slug: string;
}) {
  const [draft, setDraft] = useState<Draft>(() => draftOf(item));
  const [problem, setProblem] = useState("");
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const save = useMutation({
    mutationFn: (input: ItemInput) => loopClient.catalog.save(input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: loopKeys.catalog(slug) });
      await navigate({ params: { slug }, to: "/w/$slug/catalog" });
    },
  });
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const pricePaise = rupeesToPaise(draft.price);
    if (!draft.name.trim()) {
      setProblem("Name is missing.");
      return;
    }
    if (pricePaise === null) {
      setProblem(`Price "${draft.price}" is not a number in rupees.`);
      return;
    }
    setProblem("");
    save.mutate({
      category: draft.category.trim(),
      description: draft.description.trim(),
      gstRate: draft.gst === "" ? null : Number(draft.gst),
      hsn: draft.hsn.trim(),
      id: item?.id,
      name: draft.name.trim(),
      pricePaise,
      showPrice: draft.showPrice,
      slug,
      unit: draft.unit.trim(),
    });
  };

  return (
    <Page label="Item">
      <h2 className="text-title font-semibold">
        {item ? item.name : "Add item"}
      </h2>
      <form className="flex flex-col gap-4" noValidate onSubmit={onSubmit}>
        <div className="rounded-card border-border bg-card p-card-sm flex flex-col gap-3 border">
          <Field
            id="it-name"
            label="Name"
            onChange={(e) => set("name", e.target.value)}
            placeholder="Item name"
            required
            value={draft.name}
          />
          <div className="flex flex-col gap-1">
            <Label htmlFor="it-desc">Description</Label>
            <Textarea
              id="it-desc"
              onChange={(e) => set("description", e.target.value)}
              rows={3}
              value={draft.description}
            />
          </div>
          <div className="web:grid-cols-4 grid grid-cols-2 gap-3">
            <Field
              id="it-cat"
              label="Category"
              list="cat-list"
              onChange={(e) => set("category", e.target.value)}
              value={draft.category}
            />
            <datalist id="cat-list">
              {unique(
                items.flatMap((i) => (i.category ? [i.category] : []))
              ).map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </datalist>
            <Field
              id="it-unit"
              label="Unit (per)"
              list="unit-list"
              onChange={(e) => set("unit", e.target.value)}
              value={draft.unit}
            />
            <datalist id="unit-list">
              {unique(items.flatMap((i) => (i.unit ? [i.unit] : []))).map(
                (u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                )
              )}
            </datalist>
            <Field
              id="it-price"
              inputMode="decimal"
              label="Price"
              onChange={(e) => set("price", e.target.value)}
              placeholder="₹"
              required
              value={draft.price}
            />
            <div className="flex flex-col gap-1">
              <Label htmlFor="it-gst">GST rate</Label>
              <select
                className={SELECT}
                id="it-gst"
                onChange={(e) => set("gst", e.target.value)}
                value={draft.gst}
              >
                <option value="">Not set</option>
                {gstRatesOf(items, item?.gstRate ?? null).map((g) => (
                  <option key={g} value={String(g)}>
                    {g}%
                  </option>
                ))}
              </select>
            </div>
          </div>
          <Field
            hint="Printed on the tax invoice when set. [Codes: CA to confirm]"
            id="it-hsn"
            label="HSN / SAC code"
            onChange={(e) => set("hsn", e.target.value)}
            placeholder="Optional"
            value={draft.hsn}
          />
          <div className="flex items-center gap-2">
            <Label className="flex-1" htmlFor="it-show">
              Show price on catalog
            </Label>
            <Checkbox
              checked={draft.showPrice}
              id="it-show"
              onCheckedChange={(checked) => set("showPrice", checked)}
            />
          </div>
          <p className="text-caption text-muted-foreground">
            Price off shows “Request a quote” instead.
          </p>
          {problem ? (
            <p className="text-caption text-destructive" role="alert">
              {problem}
            </p>
          ) : null}
          {save.error ? <ErrorLine error={save.error} /> : null}
          <div className="border-border flex flex-wrap justify-end gap-2 border-t pt-3">
            <Button
              render={<Link params={{ slug }} to="/w/$slug/catalog" />}
              variant="ghost"
            >
              Cancel
            </Button>
            <Button disabled={save.isPending} type="submit">
              <Check />
              Save
            </Button>
          </div>
        </div>
      </form>
    </Page>
  );
}

export function ItemEditor({ id, slug }: { id: string; slug: string }) {
  const items = useQuery({
    queryFn: () => loopClient.catalog.list({ slug }),
    queryKey: loopKeys.catalog(slug),
  });
  if (items.isPending) {
    return (
      <Page label="Item">
        <Loading />
      </Page>
    );
  }
  if (items.error) {
    return (
      <Page label="Item">
        <ErrorLine error={items.error} />
      </Page>
    );
  }
  const item = id === "new" ? undefined : items.data.find((i) => i.id === id);
  if (id !== "new" && !item) {
    return (
      <Page label="Item">
        <p className="font-medium">No items yet</p>
        <Link
          className="text-caption underline"
          params={{ slug }}
          to="/w/$slug/catalog"
        >
          Back to catalog
        </Link>
      </Page>
    );
  }
  return <ItemForm item={item} items={items.data} key={id} slug={slug} />;
}
