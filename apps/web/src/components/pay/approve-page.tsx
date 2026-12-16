import { Button } from "@Biz4kit/ui/components/button";
import { Textarea } from "@Biz4kit/ui/components/textarea";
import { useMutation, useQuery } from "@tanstack/react-query";
import { BadgeCheck, CircleCheck, CircleX, Clock } from "lucide-react";
import { useState } from "react";
import type { ReactNode } from "react";

import { StatusPill } from "@/components/status-pill";
import { inr, methodLabel } from "@/lib/pay";
import type { ApproveApi, DecideResult } from "@/lib/pay-api";

// Approve from email (screen approve-link, D57; design/app/js/screens/notify.js linkPage).
// Minimal Biz4Kit chrome, as Sign in: one payment, approve or reject, once, within 48 hours.

function Frame({
  businessName,
  children,
}: {
  businessName?: string;
  children: ReactNode;
}) {
  return (
    <div className="bg-sidebar tab:items-center flex min-h-svh items-start justify-center p-4">
      <div className="bg-card text-card-foreground p-card tab:p-page rounded-card w-full max-w-md border shadow-lg">
        <div className="flex items-center gap-2">
          <img
            alt="Biz4Kit"
            className="h-6 w-auto dark:hidden"
            src="/brand/biz4kit-lockup.svg"
          />
          <img
            alt="Biz4Kit"
            className="hidden h-6 w-auto dark:block"
            src="/brand/biz4kit-lockup-white.svg"
          />
          {businessName ? (
            <span className="text-caption text-muted-foreground ml-auto truncate">
              {businessName}
            </span>
          ) : null}
        </div>
        {children}
      </div>
    </div>
  );
}

function Row({ k, children }: { children: ReactNode; k: string }) {
  return (
    <div className="border-border flex gap-3 border-b py-2 last:border-0">
      <span className="text-muted-foreground w-28 shrink-0">{k}</span>
      <span className="ml-auto min-w-0 text-right font-medium">{children}</span>
    </div>
  );
}

export function ApprovePage({
  api,
  token,
}: {
  api: ApproveApi;
  token: string;
}) {
  const query = useQuery({
    queryFn: () => api.get({ token }),
    queryKey: ["approve", token],
    retry: false,
  });
  const [note, setNote] = useState("");
  const decide = useMutation({
    mutationFn: (decision: "approve" | "reject") =>
      api.decide(
        decision === "reject" ? { decision, note, token } : { decision, token }
      ),
  });
  const p = query.data;

  if (query.isPending) {
    return <Frame>{null}</Frame>;
  }
  if (!p) {
    return (
      <Frame>
        <div className="mt-6 text-center" data-link-state="none">
          <p className="font-medium">This link is not valid</p>
        </div>
      </Frame>
    );
  }

  const done: DecideResult | undefined = decide.data;
  let act: ReactNode;
  if (done) {
    act = (
      <div
        className="bg-muted rounded-control mt-4 flex items-start gap-2 p-3"
        data-link-state="decided"
      >
        <CircleCheck className="size-icon mt-0.5" />
        <div>
          <StatusPill
            family="Payment"
            value={decide.variables === "reject" ? "rejected" : "approved"}
          />
          {done.invNumber ? (
            <p className="mt-1">Tax invoice {done.invNumber}.</p>
          ) : null}
          <p className="text-caption text-muted-foreground mt-1">
            This link works once.
          </p>
        </div>
      </div>
    );
  } else if (p.used) {
    act = (
      <div
        className="bg-muted rounded-control mt-4 flex items-start gap-2 p-3"
        data-link-state="used"
      >
        <CircleCheck className="size-icon mt-0.5" />
        <div>
          <p className="font-medium">Already decided</p>
          <p className="text-caption text-muted-foreground">
            This link works once.
          </p>
        </div>
      </div>
    );
  } else if (p.expired) {
    act = (
      <div
        className="bg-warning-soft text-warning rounded-control mt-4 flex items-start gap-2 p-3"
        data-link-state="expired"
      >
        <Clock className="size-icon mt-0.5" />
        <div>
          <p className="font-medium">This link has expired</p>
          <p className="text-caption">
            Email links last 48 hours from the upload. The payment still waits
            in Approvals.
          </p>
        </div>
      </div>
    );
  } else {
    act = (
      <div data-link-state="ok">
        <Button
          className="mt-4 w-full"
          disabled={decide.isPending}
          onClick={() => decide.mutate("approve")}
          size="lg"
        >
          <BadgeCheck />
          Approve {inr(p.amountPaise)}
        </Button>
        <Textarea
          aria-label="Reason"
          className="mt-3"
          onChange={(e) => setNote(e.target.value)}
          placeholder="Say why, so the uploader can fix it."
          value={note}
        />
        <Button
          className="mt-2 w-full"
          disabled={decide.isPending || !note.trim()}
          onClick={() => decide.mutate("reject")}
          variant="outline"
        >
          <CircleX />
          Reject
        </Button>
        {decide.error ? (
          <p className="text-destructive text-caption mt-2" role="alert">
            {decide.error.message}
          </p>
        ) : null}
        <p className="text-caption text-muted-foreground mt-3">
          This link works once and lasts 48 hours from the upload.
        </p>
      </div>
    );
  }

  return (
    <Frame businessName={p.businessName}>
      <h1 className="text-heading mt-4 font-sans font-semibold">
        Payment proof waiting
      </h1>
      <p className="text-muted-foreground">
        Check the proof, then approve or reject. Approved payments count as
        paid; the tax invoice number comes when the total is covered.
      </p>
      <div className="border-border rounded-control mt-3 border px-3">
        <Row k="Customer">{p.customerName}</Row>
        <Row k="Invoice">
          <span className="font-mono">{p.piNumber ?? "Draft"}</span>
        </Row>
        <Row k="Amount">
          <span className="font-mono">{inr(p.amountPaise)}</span>
        </Row>
        <Row k="Method">{p.method ? methodLabel(p.method) : "—"}</Row>
        <Row k="Reference">
          {p.reference ? <span className="font-mono">{p.reference}</span> : "—"}
        </Row>
      </div>
      {act}
    </Frame>
  );
}
