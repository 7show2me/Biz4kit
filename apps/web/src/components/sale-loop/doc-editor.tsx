import { docFromParts, renderDoc } from "@Biz4kit/api/biz/doc";
import type { DocLine } from "@Biz4kit/api/biz/doc";
import { Button } from "@Biz4kit/ui/components/button";
import { Input } from "@Biz4kit/ui/components/input";
import { Label } from "@Biz4kit/ui/components/label";
import { Textarea } from "@Biz4kit/ui/components/textarea";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { History, MessageSquare, Plus, Save, Trash2, X } from "lucide-react";
import { useEffect, useState } from "react";

import { formatPaise, paiseToRupees, rupeesToPaise } from "@/lib/money";
import { loopClient, loopKeys } from "@/lib/sale-loop-api";
import type {
  DocSaveInput,
  DocVersion,
  InvoiceDetail,
} from "@/lib/sale-loop-api";

import { DocViewRows } from "./doc-view";
import { ErrorLine } from "./parts";

// One line of the editor: qty and rate stay text while the owner types.
export interface DraftDocLine {
  gstRate: number | null;
  hsn: string;
  itemId: string | null;
  key: string;
  name: string;
  qty: string;
  rate: string;
}

export interface DraftDoc {
  discount: string;
  /** The version the editor started from; the server refuses a save over a newer one. */
  version: number;
  lines: DraftDocLine[];
  scopeText: string;
}

let nextKey = 0;
const newKey = () => {
  nextKey += 1;
  return `l${nextKey}`;
};

export const draftLine = (
  l: DocLine,
  itemId: string | null = null
): DraftDocLine => ({
  gstRate: l.gstRate,
  hsn: l.hsn ?? "",
  itemId,
  key: newKey(),
  name: l.name,
  qty: String(l.qty),
  rate: paiseToRupees(l.ratePaise),
});

export const draftFromDetail = (inv: InvoiceDetail): DraftDoc => ({
  discount: inv.discountPaise ? paiseToRupees(inv.discountPaise) : "",
  lines: inv.lines.map((l, i) => draftLine(l, inv.itemIds[i] ?? null)),
  scopeText: inv.scopeText ?? "",
  version: inv.version,
});

const qtyOf = (l: DraftDocLine) => {
  const n = Number(l.qty);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

/** The kept lines: a quantity of 0 or no name drops the line (as on the new reply form). */
const keptLines = (d: DraftDoc) =>
  d.lines.filter((l) => qtyOf(l) > 0 && l.name.trim());

export const buildDocInput = (
  slug: string,
  id: string,
  d: DraftDoc
): DocSaveInput => ({
  discountPaise: d.discount.trim() ? (rupeesToPaise(d.discount) ?? 0) : 0,
  id,
  lines: keptLines(d).map((l) => ({
    gstRate: l.gstRate,
    hsn: l.hsn.trim() || null,
    itemId: l.itemId,
    name: l.name.trim(),
    qty: qtyOf(l),
    ratePaise: rupeesToPaise(l.rate) ?? 0,
  })),
  scopeText: d.scopeText.trim() || null,
  slug,
  version: d.version,
});

/** The live preview: the same pure renderDoc the server and the PDF use. */
export function previewOf(inv: InvoiceDetail, d: DraftDoc) {
  const input = buildDocInput("", inv.id, d);
  const doc = docFromParts({
    comments: inv.comments,
    discountPaise: input.discountPaise,
    lines: input.lines.map((l) => ({
      gstRate: l.gstRate,
      hsn: l.hsn,
      name: l.name,
      qty: l.qty,
      ratePaise: l.ratePaise,
    })),
    scopeText: input.scopeText,
  });
  return renderDoc(doc, {
    audience: "owner",
    customer: inv.gst.customer,
    header: inv.header,
    ws: inv.gst.ws,
  });
}

/** Desktop gets the block editor; a phone gets the form (no block editing). */
export function useWide() {
  const query = "(min-width: 1024px)";
  const [wide, setWide] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const m = window.matchMedia(query);
    const on = () => setWide(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return wide;
}

function LineFields({
  compact,
  l,
  onChange,
  onRemove,
}: {
  compact: boolean;
  l: DraftDocLine;
  onChange: (patch: Partial<DraftDocLine>) => void;
  onRemove: () => void;
}) {
  const label = l.name || "line";
  return (
    <div
      className={
        compact
          ? "border-border flex flex-col gap-1.5 border p-2"
          : "flex items-center gap-2"
      }
      data-line
    >
      <Input
        aria-label="Line name"
        className="flex-1"
        onChange={(e) => onChange({ name: e.target.value })}
        placeholder="What for"
        value={l.name}
      />
      <div className={compact ? "grid grid-cols-2 gap-2" : "contents"}>
        <Input
          aria-label={`Quantity of ${label}`}
          className={compact ? "text-right" : "w-20 text-right"}
          inputMode="decimal"
          onChange={(e) => onChange({ qty: e.target.value })}
          value={l.qty}
        />
        <Input
          aria-label={`Rate of ${label}`}
          className={compact ? "text-right" : "w-28 text-right"}
          inputMode="decimal"
          onChange={(e) => onChange({ rate: e.target.value })}
          placeholder="₹"
          value={l.rate}
        />
      </div>
      <Button
        aria-label={`Remove ${label}`}
        onClick={onRemove}
        size="icon-xs"
        type="button"
        variant="ghost"
      >
        <Trash2 />
      </Button>
    </div>
  );
}

function Block({
  children,
  onRemove,
  title,
}: {
  children: React.ReactNode;
  onRemove?: () => void;
  title: string;
}) {
  return (
    <section
      aria-label={title}
      className="rounded-control border-border flex flex-col gap-2 border p-3"
      data-block
    >
      <div className="flex items-center gap-2">
        <h3 className="text-label font-semibold">{title}</h3>
        {onRemove ? (
          <Button
            aria-label={`Remove ${title}`}
            className="ml-auto"
            onClick={onRemove}
            size="icon-xs"
            type="button"
            variant="ghost"
          >
            <X />
          </Button>
        ) : null}
      </div>
      {children}
    </section>
  );
}

function Comments({ inv, slug }: { inv: InvoiceDetail; slug: string }) {
  const queryClient = useQueryClient();
  const [text, setText] = useState("");
  const add = useMutation({
    mutationFn: () => loopClient.doc.comment({ id: inv.id, slug, text }),
    onSuccess: async () => {
      setText("");
      await queryClient.invalidateQueries({
        queryKey: loopKeys.invoice(slug, inv.id),
      });
    },
  });
  return (
    <Block title="Comments">
      <p className="text-caption text-muted-foreground">
        For your team only. The customer does not see them.
      </p>
      <ul className="flex flex-col gap-1">
        {inv.comments.map((c) => (
          <li className="text-caption" key={c.id}>
            <span className="font-medium">{c.author}:</span> {c.text}
          </li>
        ))}
      </ul>
      <div className="flex gap-2">
        <Input
          aria-label="New comment"
          onChange={(e) => setText(e.target.value)}
          value={text}
        />
        <Button
          disabled={!text.trim() || add.isPending}
          onClick={() => add.mutate()}
          type="button"
          variant="outline"
        >
          <MessageSquare />
          Add comment
        </Button>
      </div>
      {add.error ? <ErrorLine error={add.error} /> : null}
    </Block>
  );
}

function Versions({
  inv,
  onUse,
}: {
  inv: InvoiceDetail;
  onUse: (v: DocVersion) => void;
}) {
  return (
    <Block title="Versions">
      <p className="text-caption text-muted-foreground">
        Now: version {inv.version}. Saving makes a new version under the same
        number.
      </p>
      {inv.versions.length ? (
        <ul className="flex flex-col gap-1">
          {inv.versions.map((v) => (
            <li
              className="text-caption flex items-center gap-2"
              data-version
              key={v.version}
            >
              <History className="size-3" />
              <span>
                Version {v.version} · {formatPaise(v.totalPaise)}
                {v.by ? ` · ${v.by}` : ""}
              </span>
              <Button
                className="ml-auto"
                onClick={() => onUse(v)}
                size="xs"
                type="button"
                variant="outline"
              >
                Use in editor
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-caption text-muted-foreground">
          No earlier versions.
        </p>
      )}
    </Block>
  );
}

export function DocEditor({
  inv,
  onClose,
  slug,
  wide,
}: {
  inv: InvoiceDetail;
  onClose: () => void;
  slug: string;
  wide: boolean;
}) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<DraftDoc>(() => draftFromDetail(inv));
  const [hasScope, setHasScope] = useState(Boolean(inv.scopeText));
  const setLine = (key: string, patch: Partial<DraftDocLine>) =>
    setDraft((d) => ({
      ...d,
      lines: d.lines.map((l) => (l.key === key ? { ...l, ...patch } : l)),
    }));
  const addLine = () =>
    setDraft((d) => ({
      ...d,
      lines: [
        ...d.lines,
        {
          gstRate: null,
          hsn: "",
          itemId: null,
          key: newKey(),
          name: "",
          qty: "1",
          rate: "",
        },
      ],
    }));
  const useVersion = (v: DocVersion) => {
    setDraft((d) => ({
      ...d,
      discount: v.discountPaise ? paiseToRupees(v.discountPaise) : "",
      lines: v.lines.map((l) => draftLine(l)),
      scopeText: v.scopeText ?? "",
    }));
    setHasScope(Boolean(v.scopeText));
  };

  const save = useMutation({
    mutationFn: () => loopClient.doc.save(buildDocInput(slug, inv.id, draft)),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: loopKeys.invoice(slug, inv.id),
        }),
        queryClient.invalidateQueries({ queryKey: loopKeys.invoices(slug) }),
      ]);
      onClose();
    },
  });
  const ready = keptLines(draft).length > 0;
  const view = previewOf(inv, draft);

  const lines = (
    <div className="flex flex-col gap-2">
      {draft.lines.map((l) => (
        <LineFields
          compact={!wide}
          key={l.key}
          l={l}
          onChange={(patch) => setLine(l.key, patch)}
          onRemove={() =>
            setDraft((d) => ({
              ...d,
              lines: d.lines.filter((x) => x.key !== l.key),
            }))
          }
        />
      ))}
      <Button onClick={addLine} size="xs" type="button" variant="outline">
        <Plus />
        Add line
      </Button>
      <p className="text-caption text-muted-foreground">
        Set a quantity to 0 to drop a line.
      </p>
    </div>
  );
  const scope = (
    <Textarea
      aria-label="Scope text"
      onChange={(e) => setDraft((d) => ({ ...d, scopeText: e.target.value }))}
      placeholder="What the work covers"
      value={draft.scopeText}
    />
  );
  const discount = (
    <div className="flex flex-col gap-1">
      <Label htmlFor="doc-discount">Discount</Label>
      <Input
        className="w-32 text-right"
        id="doc-discount"
        inputMode="decimal"
        onChange={(e) => setDraft((d) => ({ ...d, discount: e.target.value }))}
        placeholder="₹"
        value={draft.discount}
      />
    </div>
  );

  const actions = (
    <div className="flex flex-col gap-2">
      {save.error ? <ErrorLine error={save.error} /> : null}
      <div className="flex justify-end gap-2">
        <Button onClick={onClose} type="button" variant="ghost">
          Cancel
        </Button>
        <Button
          disabled={!ready || save.isPending}
          onClick={() => save.mutate()}
          type="button"
        >
          <Save />
          Save as version {inv.version + 1}
        </Button>
      </div>
    </div>
  );

  if (wide) {
    return (
      <div className="flex gap-4" data-editor="blocks">
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          {hasScope ? (
            <Block
              onRemove={() => {
                setHasScope(false);
                setDraft((d) => ({ ...d, scopeText: "" }));
              }}
              title="Scope text"
            >
              {scope}
            </Block>
          ) : (
            <Button
              onClick={() => setHasScope(true)}
              size="xs"
              type="button"
              variant="outline"
            >
              <Plus />
              Add scope text
            </Button>
          )}
          <Block title="Lines">{lines}</Block>
          <Block title="Totals and GST">
            {discount}
            <p className="text-caption text-muted-foreground">
              GST is worked out from the customer&apos;s state. See the preview.
            </p>
          </Block>
          <Comments inv={inv} slug={slug} />
          <Versions inv={inv} onUse={useVersion} />
          {actions}
        </div>
        <div className="w-96 shrink-0">
          <p className="text-label mb-1 font-medium">Preview</p>
          <DocViewRows view={view} />
        </div>
      </div>
    );
  }
  return (
    <form
      className="flex flex-col gap-3"
      data-editor="form"
      onSubmit={(e) => {
        e.preventDefault();
        if (ready) {
          save.mutate();
        }
      }}
    >
      <div className="flex flex-col gap-1.5">
        <p className="text-label font-medium">Lines</p>
        {lines}
      </div>
      <div className="flex flex-col gap-1.5">
        <p className="text-label font-medium">Scope text</p>
        {scope}
      </div>
      {discount}
      <div>
        <p className="text-label mb-1 font-medium">Preview</p>
        <DocViewRows view={view} />
      </div>
      {actions}
    </form>
  );
}
