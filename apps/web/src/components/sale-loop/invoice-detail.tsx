import { Button } from "@Biz4kit/ui/components/button";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { BadgeCheck, Copy, MessageCircle, Smartphone } from "lucide-react";
import { toast } from "sonner";

import { StatusPill } from "@/components/status-pill";
import { METHODS, fmtDate } from "@/lib/money";
import { loopClient, loopKeys } from "@/lib/sale-loop-api";
import type {
  InvoiceDetail as Detail,
  Line,
  Totals,
} from "@/lib/sale-loop-api";
import { FAMILIES } from "@/lib/status";

import { DocNo, ErrorLine, InvoiceStatus, Loading, Money, Page } from "./parts";

// The pay link as the customer opens it, and a WhatsApp share that carries the link only.
export const payUrlOf = (origin: string, payPath: string) =>
  `${origin.replace(/\/$/u, "")}${payPath}`;
export const whatsAppUrlOf = (url: string) =>
  `https://wa.me/?text=${encodeURIComponent(url)}`;

function TotalRow({ label, paise }: { label: string; paise: number }) {
  return (
    <div className="flex justify-between">
      <span className="text-muted-foreground">{label}</span>
      <Money paise={paise} />
    </div>
  );
}

// Totals box as sales.js totalsBox: the rate shows in the label when every line has one rate.
function TotalsBox({ lines, totals }: { lines: Line[]; totals: Totals }) {
  const rates = [...new Set(lines.map((l) => l.gstRate ?? 0))];
  const half = rates.length === 1 ? ` ${(rates[0] ?? 0) / 2}%` : "";
  const full = rates.length === 1 ? ` ${rates[0] ?? 0}%` : "";
  return (
    <div className="flex justify-end">
      <div
        className="tab:w-56 text-body-sm flex w-full flex-col gap-1"
        data-totals
      >
        <TotalRow label="Taxable" paise={totals.subtotalPaise} />
        {totals.igstPaise ? (
          <TotalRow label={`IGST${full}`} paise={totals.igstPaise} />
        ) : null}
        {totals.cgstPaise ? (
          <TotalRow label={`CGST${half}`} paise={totals.cgstPaise} />
        ) : null}
        {totals.sgstPaise ? (
          <TotalRow label={`SGST${half}`} paise={totals.sgstPaise} />
        ) : null}
        <div className="border-border flex justify-between border-t pt-1 font-semibold">
          <span>Total</span>
          <Money className="text-money" paise={totals.totalPaise} />
        </div>
      </div>
    </div>
  );
}

function PaymentStatus({ status }: { status: string }) {
  return (FAMILIES.Payment as readonly string[]).includes(status) ? (
    <StatusPill family="Payment" value={status} />
  ) : (
    <span className="text-caption text-muted-foreground">{status}</span>
  );
}

function PayLink({ payPath }: { payPath: string }) {
  const url = payUrlOf(window.location.origin, payPath);
  const copy = async () => {
    await navigator.clipboard.writeText(url);
    toast.success("Copied");
  };
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-label font-medium">Pay page</p>
      <p className="text-code text-muted-foreground font-mono break-all">
        {url}
      </p>
      <div className="grid grid-cols-2 gap-2">
        <Button onClick={copy} type="button" variant="outline">
          <Copy />
          Copy link
        </Button>
        <Button
          render={
            <a
              aria-label="WhatsApp"
              href={whatsAppUrlOf(url)}
              rel="noreferrer"
              target="_blank"
            />
          }
          variant="outline"
        >
          <MessageCircle />
          WhatsApp
        </Button>
        <Button
          className="col-span-2"
          render={
            <a
              aria-label="Pay page"
              href={payPath}
              rel="noreferrer"
              target="_blank"
            />
          }
          variant="outline"
        >
          <Smartphone />
          Pay page
        </Button>
      </div>
    </div>
  );
}

function DetailView({ inv, slug }: { inv: Detail; slug: string }) {
  const pending = inv.payments.filter((p) => p.status === "pending");
  const open = Math.max(0, inv.totalPaise - inv.paidPaise);
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-title font-semibold">
          <DocNo value={inv.invNumber ?? inv.piNumber} />
        </h2>
        <InvoiceStatus status={inv.status} />
        {inv.payBy && !inv.invNumber ? (
          <span className="text-caption text-muted-foreground">
            {inv.status === "expired" ? "Expired" : "Pay by"}{" "}
            {fmtDate(inv.payBy)}
          </span>
        ) : null}
      </div>
      <p className="text-muted-foreground">
        {inv.customerName}
        {inv.invNumber && inv.piNumber ? (
          <>
            {" · Was "}
            <span className="font-mono">{inv.piNumber}</span>
          </>
        ) : null}
      </p>

      <div className="web:flex-row flex flex-col gap-4">
        <div className="flex min-w-0 flex-1 flex-col gap-3">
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
                {inv.lines.map((l, index) => (
                  // Lines are snapshots without ids; their order is fixed.
                  // oxlint-disable-next-line no-array-index-key -- fixed order
                  <tr className="border-border border-t" key={index}>
                    <td className="px-2 py-1">
                      <span className="font-medium">{l.name}</span>
                      {l.hsn ? (
                        <span className="text-caption text-muted-foreground block">
                          HSN / SAC {l.hsn}
                        </span>
                      ) : null}
                    </td>
                    <td className="px-2 py-1 text-right font-mono">{l.qty}</td>
                    <td className="px-2 py-1 text-right">
                      <Money paise={l.ratePaise} />
                    </td>
                    <td className="px-2 py-1 text-right">
                      <Money paise={l.amountPaise} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <TotalsBox lines={inv.lines} totals={inv.totals} />
        </div>

        <aside className="web:w-aside flex shrink-0 flex-col gap-3">
          {pending.length ? (
            <Button render={<Link params={{ slug }} to="/w/$slug/approvals" />}>
              <BadgeCheck />
              Review proof
            </Button>
          ) : null}
          <div className="rounded-control bg-muted flex flex-col gap-1 p-3">
            <div className="flex justify-between">
              <span>Total</span>
              <Money paise={inv.totalPaise} />
            </div>
            <div className="flex justify-between">
              <span>Approved</span>
              <Money paise={inv.paidPaise} />
            </div>
            <div className="flex justify-between font-medium">
              <span>Still due</span>
              <Money paise={open} />
            </div>
          </div>
          <div className="flex flex-col gap-1">
            <p className="text-label font-medium">Payments</p>
            {inv.payments.length ? (
              <ul className="flex flex-col gap-2" data-payments>
                {inv.payments.map((p) => (
                  <li
                    className="rounded-control border-border border p-2"
                    key={p.id}
                  >
                    <div className="flex items-center gap-2">
                      <PaymentStatus status={p.status} />
                      <Money className="ml-auto" paise={p.amountPaise} />
                    </div>
                    <p className="text-caption text-muted-foreground mt-1">
                      {[
                        (p.method && METHODS[p.method]) ?? "Payment",
                        p.reference,
                        p.byCustomer ? "by the customer" : "recorded",
                        fmtDate(p.uploadedAt),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-caption text-muted-foreground">
                No payments yet.
              </p>
            )}
          </div>
          {inv.status === "paid" ? null : <PayLink payPath={inv.payPath} />}
        </aside>
      </div>
    </>
  );
}

export function InvoiceDetail({ id, slug }: { id: string; slug: string }) {
  const inv = useQuery({
    queryFn: () => loopClient.invoices.get({ id, slug }),
    queryKey: loopKeys.invoice(slug, id),
  });
  return (
    <Page label="Invoice">
      {inv.isPending ? <Loading /> : null}
      {inv.error ? <ErrorLine error={inv.error} /> : null}
      {inv.data ? <DetailView inv={inv.data} slug={slug} /> : null}
    </Page>
  );
}
