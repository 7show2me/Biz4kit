import { Button } from "@Biz4kit/ui/components/button";
import { Input } from "@Biz4kit/ui/components/input";
import { Label } from "@Biz4kit/ui/components/label";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Pencil, Plus, Send, X } from "lucide-react";
import { useState } from "react";
import type { FormEvent } from "react";

import { formatPaise, paiseToRupees, rupeesToPaise } from "@/lib/money";
import { loopClient, loopKeys } from "@/lib/sale-loop-api";
import type {
  Customer,
  Item,
  ReplyCreated,
  ReplyInput,
} from "@/lib/sale-loop-api";

import { ErrorLine, Money } from "./parts";

// One line of the form: qty and rate stay text while the owner types.
export interface DraftLine {
  gstRate: number | null;
  hsn: string;
  itemId: string | null;
  key: string;
  name: string;
  qty: string;
  rate: string;
}

const digits = (text: string) => text.replaceAll(/\D/gu, "");

export const lineFromItem = (item: Item): DraftLine => ({
  gstRate: item.gstRate,
  hsn: item.hsn ?? "",
  itemId: item.id,
  key: item.id,
  name: item.name,
  qty: "1",
  rate: paiseToRupees(item.pricePaise),
});

const qtyOf = (line: DraftLine) => {
  const n = Number(line.qty);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

const amountOf = (line: DraftLine) =>
  Math.round(qtyOf(line) * (rupeesToPaise(line.rate) ?? 0));

// The replies.create input from the form. Lines with quantity 0 are dropped
// ("Set a quantity to 0 to drop a line", sales.js).
export function buildReplyInput(
  slug: string,
  customerId: string,
  lines: DraftLine[],
  payBy: string
): ReplyInput {
  return {
    customerId,
    lines: lines
      .filter((l) => qtyOf(l) > 0 && l.name.trim())
      .map((l) => ({
        gstRate: l.gstRate,
        hsn: l.hsn,
        itemId: l.itemId,
        name: l.name.trim(),
        qty: qtyOf(l),
        ratePaise: rupeesToPaise(l.rate) ?? 0,
      })),
    ...(payBy ? { payBy } : {}),
    slug,
  };
}

export function NewReplyForm({
  onCancel,
  onCreated,
  slug,
}: {
  onCancel?: () => void;
  onCreated: (created: ReplyCreated) => void;
  slug: string;
}) {
  const customers = useQuery({
    queryFn: () => loopClient.customers.list({ slug }),
    queryKey: loopKeys.customers(slug),
  });
  const items = useQuery({
    queryFn: () => loopClient.catalog.list({ slug }),
    queryKey: loopKeys.catalog(slug),
  });
  const queryClient = useQueryClient();
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [q, setQ] = useState("");
  const [newName, setNewName] = useState("");
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [payBy, setPayBy] = useState("");
  const [customCount, setCustomCount] = useState(0);

  const create = useMutation({
    mutationFn: async () => {
      let customerId = customer?.id;
      if (!customerId) {
        const made = await loopClient.customers.save({
          name: newName.trim(),
          phone: q.trim(),
          slug,
        });
        customerId = made.id;
      }
      return loopClient.replies.create(
        buildReplyInput(slug, customerId, lines, payBy)
      );
    },
    onSuccess: async (created) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: loopKeys.invoices(slug) }),
        queryClient.invalidateQueries({ queryKey: loopKeys.customers(slug) }),
      ]);
      onCreated(created);
    },
  });

  const query = q.trim();
  const qd = digits(query);
  const hits = query
    ? (customers.data ?? [])
        .filter(
          (k) =>
            k.name.toLowerCase().includes(query.toLowerCase()) ||
            (qd.length >= 3 && digits(k.phone ?? "").includes(qd))
        )
        .slice(0, 5)
    : [];
  const isNew =
    !customer &&
    qd.length >= 10 &&
    !hits.some((k) => digits(k.phone ?? "").endsWith(qd.slice(-10)));

  const visible = (items.data ?? []).filter((i) => i.active);
  const toggleItem = (item: Item) =>
    setLines((ls) =>
      ls.some((l) => l.itemId === item.id)
        ? ls.filter((l) => l.itemId !== item.id)
        : [...ls, lineFromItem(item)]
    );
  const addAnyAmount = () => {
    setCustomCount((n) => n + 1);
    setLines((ls) => [
      ...ls,
      {
        gstRate: null,
        hsn: "",
        itemId: null,
        key: `any-${customCount}`,
        name: "",
        qty: "1",
        rate: "",
      },
    ]);
  };
  const setLine = (key: string, patch: Partial<DraftLine>) =>
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  const taxable = lines.reduce((sum, l) => sum + amountOf(l), 0);
  const ready =
    (customer !== null || (isNew && newName.trim() !== "")) && taxable > 0;

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (ready) {
      create.mutate();
    }
  };

  return (
    <form className="flex flex-col gap-3" onSubmit={onSubmit}>
      <div className="flex flex-col gap-1.5">
        <p className="text-label font-medium">Customer</p>
        {customer ? (
          <div className="border-input flex h-8 items-center gap-2 border px-2.5">
            <span className="font-medium">{customer.name}</span>
            {customer.phone ? (
              <span className="text-muted-foreground font-mono">
                {customer.phone}
              </span>
            ) : null}
            <Button
              aria-label="Change customer"
              className="ml-auto"
              onClick={() => setCustomer(null)}
              size="icon-xs"
              type="button"
              variant="ghost"
            >
              <X />
            </Button>
          </div>
        ) : (
          <>
            <Input
              aria-label="Customer name or phone"
              onChange={(e) => setQ(e.target.value)}
              placeholder="Name or phone number"
              value={q}
            />
            {hits.length ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-caption text-muted-foreground">
                  Found:
                </span>
                {hits.map((k) => (
                  <Button
                    key={k.id}
                    onClick={() => setCustomer(k)}
                    size="xs"
                    type="button"
                    variant="outline"
                  >
                    {k.name}
                  </Button>
                ))}
              </div>
            ) : null}
            {isNew ? (
              <>
                <Input
                  aria-label="New customer name"
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Name of the new customer"
                  value={newName}
                />
                <p className="text-caption text-muted-foreground">
                  A new phone number adds a customer.
                </p>
              </>
            ) : null}
          </>
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <p className="text-label font-medium">Items</p>
        <div className="flex flex-wrap gap-1.5">
          {visible.map((item) => {
            const on = lines.some((l) => l.itemId === item.id);
            return (
              <Button
                aria-pressed={on}
                key={item.id}
                onClick={() => toggleItem(item)}
                size="xs"
                type="button"
                variant={on ? "secondary" : "outline"}
              >
                {on ? <Check /> : <Plus />}
                {item.name} · {formatPaise(item.pricePaise)}
              </Button>
            );
          })}
          <Button
            onClick={addAnyAmount}
            size="xs"
            type="button"
            variant="outline"
          >
            <Pencil />
            Any amount
          </Button>
        </div>
        {lines.length ? (
          <div className="rounded-control border-border overflow-x-auto border">
            <table className="w-full border-collapse">
              <thead className="bg-muted">
                <tr>
                  <th className="px-2 py-1 text-left">Item</th>
                  <th className="px-2 py-1 text-right">Qty</th>
                  <th className="px-2 py-1 text-right">Rate</th>
                  <th className="px-2 py-1 text-right">Amount</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((l) => (
                  <tr className="border-border border-t" data-line key={l.key}>
                    <td className="px-2 py-1">
                      {l.itemId ? (
                        <span className="font-medium">{l.name}</span>
                      ) : (
                        <Input
                          aria-label="Line name"
                          onChange={(e) =>
                            setLine(l.key, { name: e.target.value })
                          }
                          placeholder="What for"
                          value={l.name}
                        />
                      )}
                    </td>
                    <td className="px-2 py-1 text-right">
                      <Input
                        aria-label={`Quantity of ${l.name || "line"}`}
                        className="w-16 text-right"
                        inputMode="decimal"
                        onChange={(e) =>
                          setLine(l.key, { qty: e.target.value })
                        }
                        value={l.qty}
                      />
                    </td>
                    <td className="px-2 py-1 text-right">
                      <Input
                        aria-label={`Rate of ${l.name || "line"}`}
                        className="w-24 text-right"
                        inputMode="decimal"
                        onChange={(e) =>
                          setLine(l.key, { rate: e.target.value })
                        }
                        placeholder="₹"
                        value={l.rate}
                      />
                    </td>
                    <td className="px-2 py-1 text-right">
                      <Money paise={amountOf(l)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-caption text-muted-foreground">
            Tap items to add them, or Any amount.
          </p>
        )}
        <p className="text-caption text-muted-foreground">
          Set a quantity to 0 to drop a line.
        </p>
        <div className="flex justify-end">
          <div className="tab:w-56 flex w-full justify-between">
            <span className="text-muted-foreground">Taxable</span>
            <Money paise={taxable} />
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-1">
        <Label htmlFor="nr-payby">Pay by</Label>
        <Input
          id="nr-payby"
          onChange={(e) => setPayBy(e.target.value)}
          type="date"
          value={payBy}
        />
      </div>

      <p className="text-caption text-muted-foreground">
        Creates proforma <span className="font-mono">PI-</span>; it becomes a
        tax invoice <span className="font-mono">INV-</span> when the payment is
        approved (D60).
      </p>
      {create.error ? <ErrorLine error={create.error} /> : null}
      <div className="flex justify-end gap-2">
        {onCancel ? (
          <Button onClick={onCancel} type="button" variant="ghost">
            Cancel
          </Button>
        ) : null}
        <Button disabled={!ready || create.isPending} type="submit">
          <Send />
          Share and create
        </Button>
      </div>
    </form>
  );
}
