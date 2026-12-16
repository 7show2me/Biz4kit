import { Button } from "@Biz4kit/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@Biz4kit/ui/components/dialog";
import { Label } from "@Biz4kit/ui/components/label";
import { Textarea } from "@Biz4kit/ui/components/textarea";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { CircleCheck, CircleX, Image, Mail } from "lucide-react";
import { useState } from "react";
import type { ReactNode } from "react";

import { StatusPill } from "@/components/status-pill";
import { METHODS, fmtDate } from "@/lib/money";
import { loopClient, loopKeys } from "@/lib/sale-loop-api";
import type { PendingPayment } from "@/lib/sale-loop-api";

import { OutboxPanel } from "./outbox-panel";
import { DocNo, ErrorLine, Loading, Money, Page } from "./parts";

interface Decided {
  amountPaise: number;
  customerName: string;
  id: string;
  invNumber: string | null;
  note?: string;
  status: "approved" | "rejected";
}

function ProofDialog({
  onClose,
  payment,
  slug,
}: {
  onClose: () => void;
  payment: PendingPayment;
  slug: string;
}) {
  const proof = useQuery({
    queryFn: () => loopClient.payments.proof({ id: payment.id, slug }),
    queryKey: ["loop", slug, "proof", payment.id],
  });
  const src = proof.data
    ? `data:${proof.data.type};base64,${proof.data.dataBase64}`
    : "";
  return (
    <Dialog onOpenChange={(open) => (open ? null : onClose())} open>
      <DialogContent className="tab:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            Payment proof {proof.data ? proof.data.name : ""}
          </DialogTitle>
        </DialogHeader>
        {proof.isPending ? <Loading /> : null}
        {proof.error ? <ErrorLine error={proof.error} /> : null}
        {proof.data?.type === "application/pdf" ? (
          <object
            aria-label={`Payment proof ${proof.data.name}`}
            className="h-svh max-h-96 w-full"
            data={src}
            type="application/pdf"
          >
            <a download={proof.data.name} href={src}>
              {proof.data.name}
            </a>
          </object>
        ) : null}
        {proof.data && proof.data.type !== "application/pdf" ? (
          <img
            alt={`Payment proof ${proof.data.name}`}
            className="rounded-control mx-auto max-h-96 object-contain"
            src={src}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function FactRow({ children, label }: { children: ReactNode; label: string }) {
  return (
    <div className="border-border h-row-sm flex items-center border-b last:border-0">
      <span className="text-muted-foreground">{label}</span>
      <span className="ml-auto">{children}</span>
    </div>
  );
}

function PaymentCard({
  onDecided,
  payment,
  slug,
}: {
  onDecided: (decided: Decided) => void;
  payment: PendingPayment;
  slug: string;
}) {
  const [note, setNote] = useState("");
  const [showProof, setShowProof] = useState(false);
  const queryClient = useQueryClient();
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: loopKeys.pending(slug) }),
      queryClient.invalidateQueries({ queryKey: loopKeys.invoices(slug) }),
    ]);
  const approve = useMutation({
    mutationFn: () => loopClient.payments.approve({ id: payment.id, slug }),
    onSuccess: async (out) => {
      onDecided({
        amountPaise: payment.amountPaise,
        customerName: payment.customerName,
        id: payment.id,
        invNumber: out.invNumber,
        status: "approved",
      });
      await refresh();
    },
  });
  const reject = useMutation({
    mutationFn: () =>
      loopClient.payments.reject({ id: payment.id, note: note.trim(), slug }),
    onSuccess: async () => {
      onDecided({
        amountPaise: payment.amountPaise,
        customerName: payment.customerName,
        id: payment.id,
        invNumber: null,
        note: note.trim(),
        status: "rejected",
      });
      await refresh();
    },
  });
  const busy = approve.isPending || reject.isPending;
  const noteId = `rej-note-${payment.id}`;
  return (
    <li
      className="rounded-card border-border bg-card p-card-sm flex flex-col gap-3 border"
      data-pay={payment.id}
    >
      <div className="flex flex-wrap items-center gap-2">
        <StatusPill family="Payment" value="pending" />
        <span className="text-caption text-muted-foreground">
          Uploaded {fmtDate(payment.uploadedAt)}
        </span>
      </div>
      <h3 className="text-title flex flex-wrap items-baseline gap-2 font-semibold">
        <Money className="text-money-lg" paise={payment.amountPaise} />
        from {payment.customerName}
      </h3>
      <div className="flex flex-col">
        <FactRow label="Invoice">
          <Link
            className="hover:underline"
            params={{ id: payment.invoiceId, slug }}
            to="/w/$slug/invoices/$id"
          >
            <DocNo value={payment.piNumber} />
          </Link>
        </FactRow>
        <FactRow label="Method">
          {(payment.method && METHODS[payment.method]) ?? "—"}
        </FactRow>
        <FactRow label="Reference">
          {payment.reference ? (
            <span className="font-mono">{payment.reference}</span>
          ) : (
            "—"
          )}
        </FactRow>
        <FactRow label="Paid on">{fmtDate(payment.uploadedAt)}</FactRow>
      </div>
      {payment.hasProof ? (
        <Button
          onClick={() => setShowProof(true)}
          type="button"
          variant="outline"
        >
          <Image />
          Review proof
        </Button>
      ) : (
        <p className="text-caption text-muted-foreground">No proof attached</p>
      )}
      <Button
        data-approve={payment.id}
        disabled={busy}
        onClick={() => approve.mutate()}
        size="lg"
        type="button"
      >
        <CircleCheck />
        Approve
      </Button>
      {approve.error ? <ErrorLine error={approve.error} /> : null}
      <form
        className="flex flex-col gap-1"
        onSubmit={(e) => {
          e.preventDefault();
          if (note.trim()) {
            reject.mutate();
          }
        }}
      >
        <Label htmlFor={noteId}>Reject with a note</Label>
        <Textarea
          id={noteId}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Amount on screenshot doesn't match…"
          rows={2}
          value={note}
        />
        <Button
          disabled={busy || !note.trim()}
          type="submit"
          variant="destructive"
        >
          <CircleX />
          Reject
        </Button>
        {reject.error ? <ErrorLine error={reject.error} /> : null}
      </form>
      {showProof ? (
        <ProofDialog
          onClose={() => setShowProof(false)}
          payment={payment}
          slug={slug}
        />
      ) : null}
    </li>
  );
}

export function Approvals({ slug }: { slug: string }) {
  const [done, setDone] = useState<Decided[]>([]);
  const [outbox, setOutbox] = useState(false);
  const pending = useQuery({
    queryFn: () => loopClient.payments.pending({ slug }),
    queryKey: loopKeys.pending(slug),
  });
  const decidedIds = new Set(done.map((d) => d.id));
  const waiting = (pending.data ?? []).filter((p) => !decidedIds.has(p.id));
  return (
    <Page label="Approvals">
      <div className="flex items-center gap-2">
        <h2 className="text-title font-semibold">Waiting</h2>
        <span className="text-caption text-muted-foreground">
          {waiting.length}
        </span>
        {import.meta.env.PROD ? null : (
          <Button
            className="ml-auto"
            onClick={() => setOutbox(true)}
            size="sm"
            type="button"
            variant="ghost"
          >
            <Mail />
            Outbox (dev)
          </Button>
        )}
      </div>
      {pending.isPending ? <Loading /> : null}
      {pending.error ? <ErrorLine error={pending.error} /> : null}
      {pending.data && waiting.length === 0 ? (
        <div className="flex flex-col gap-1">
          <p className="font-medium">Nothing to approve</p>
          <p className="text-caption text-muted-foreground">
            Payments recorded by your team or paid on the pay page wait here for
            approval.
          </p>
        </div>
      ) : null}
      {waiting.length ? (
        <ul className="tab:grid-cols-2 grid gap-3">
          {waiting.map((p) => (
            <PaymentCard
              key={p.id}
              onDecided={(d) => setDone((list) => [d, ...list])}
              payment={p}
              slug={slug}
            />
          ))}
        </ul>
      ) : null}
      <h2 className="text-title font-semibold">Done today</h2>
      {done.length ? (
        <ul aria-label="Done today" className="flex flex-col gap-2">
          {done.map((d) => (
            <li
              className="rounded-control border-border flex flex-col gap-1 border p-2"
              key={d.id}
            >
              <div className="flex">
                <span>{d.customerName}</span>
                <Money className="ml-auto" paise={d.amountPaise} />
              </div>
              <div className="flex items-center gap-2">
                <StatusPill family="Payment" value={d.status} />
                {d.invNumber ? <DocNo value={d.invNumber} /> : null}
              </div>
              {d.note ? (
                <p className="text-caption text-muted-foreground">
                  {`"${d.note}"`}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-caption text-muted-foreground">
          Nothing decided yet today.
        </p>
      )}
      {outbox ? (
        <OutboxPanel onClose={() => setOutbox(false)} slug={slug} />
      ) : null}
    </Page>
  );
}
