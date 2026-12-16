import { Input } from "@Biz4kit/ui/components/input";
import { Label } from "@Biz4kit/ui/components/label";
import type { ComponentProps, ReactNode } from "react";

import { StatusPill } from "@/components/status-pill";
import { formatPaise } from "@/lib/money";
import { FAMILIES } from "@/lib/status";

// A native select, styled like the shared Input.
export const SELECT =
  "border-input h-8 w-full rounded-none border bg-transparent px-2.5 text-xs";

// A labelled input with an optional hint, as the prototype's field() helper.
export function Field({
  hint,
  id,
  label,
  ...props
}: ComponentProps<"input"> & { hint?: ReactNode; id: string; label: string }) {
  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} {...props} />
      {hint ? (
        <p className="text-caption text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}

export function Money({
  className,
  paise,
}: {
  className?: string;
  paise: number;
}) {
  return (
    <span className={`font-mono tabular-nums ${className ?? ""}`}>
      {formatPaise(paise)}
    </span>
  );
}

// PI- / INV- numbers are shown in the code face, as C() in the prototype.
export function DocNo({ value }: { value: string | null }) {
  return value ? (
    <span className="text-code font-mono">{value}</span>
  ) : (
    <span className="text-caption text-muted-foreground">Not numbered</span>
  );
}

// A reply's statuses are a subset of an invoice's; the server sends the key.
export function InvoiceStatus({ status }: { status: string }) {
  if ((FAMILIES.Reply as readonly string[]).includes(status)) {
    return <StatusPill family="Reply" value={status} />;
  }
  if ((FAMILIES.Invoice as readonly string[]).includes(status)) {
    return <StatusPill family="Invoice" value={status} />;
  }
  return <span className="text-caption text-muted-foreground">{status}</span>;
}

export function Page({
  children,
  label,
}: {
  children: ReactNode;
  label: string;
}) {
  return (
    <section aria-label={label} className="tab:p-page flex flex-col gap-3 p-4">
      {children}
    </section>
  );
}

export function Loading() {
  return <p className="text-caption text-muted-foreground">Loading…</p>;
}

export function ErrorLine({ error }: { error: unknown }) {
  return (
    <p className="text-caption text-destructive" role="alert">
      {error instanceof Error ? error.message : "Something went wrong."}
    </p>
  );
}
