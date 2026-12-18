import { Button } from "@Biz4kit/ui/components/button";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  BadgeCheck,
  Copy,
  FileDown,
  MessageCircle,
  Pencil,
  Smartphone,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { StatusPill } from "@/components/status-pill";
import { METHODS, fmtDate } from "@/lib/money";
import { loopClient, loopKeys } from "@/lib/sale-loop-api";
import type { DocFile, InvoiceDetail as Detail } from "@/lib/sale-loop-api";
import { FAMILIES } from "@/lib/status";

import { DocEditor, useWide } from "./doc-editor";
import { DocViewRows } from "./doc-view";
import { DocNo, ErrorLine, InvoiceStatus, Loading, Money, Page } from "./parts";

// The pay link as the customer opens it, and a WhatsApp share that carries the link only.
export const payUrlOf = (origin: string, payPath: string) =>
  `${origin.replace(/\/$/u, "")}${payPath}`;
export const whatsAppUrlOf = (url: string) =>
  `https://wa.me/?text=${encodeURIComponent(url)}`;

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

// Save the PDF the server draws from the same view as the page above.
function saveFile(file: DocFile) {
  const bytes = Uint8Array.from(
    atob(file.dataBase64),
    (c) => c.codePointAt(0) ?? 0
  );
  const url = URL.createObjectURL(new Blob([bytes], { type: file.type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  a.click();
  URL.revokeObjectURL(url);
}

function DetailView({ inv, slug }: { inv: Detail; slug: string }) {
  const [editing, setEditing] = useState(false);
  const wide = useWide();
  const download = useMutation({
    mutationFn: async () =>
      saveFile(await loopClient.doc.pdf({ id: inv.id, slug })),
  });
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
          {editing ? (
            <DocEditor
              inv={inv}
              onClose={() => setEditing(false)}
              slug={slug}
              wide={wide}
            />
          ) : (
            <>
              <DocViewRows view={inv.view} />
              <div className="flex flex-wrap gap-2">
                {inv.editable ? (
                  <Button
                    onClick={() => setEditing(true)}
                    type="button"
                    variant="outline"
                  >
                    <Pencil />
                    Edit document
                  </Button>
                ) : null}
                <Button
                  onClick={() => download.mutate()}
                  type="button"
                  variant="outline"
                >
                  <FileDown />
                  PDF
                </Button>
              </div>
              {download.error ? <ErrorLine error={download.error} /> : null}
            </>
          )}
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
