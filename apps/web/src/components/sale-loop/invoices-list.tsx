import { Button } from "@Biz4kit/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@Biz4kit/ui/components/dialog";
import { Empty, EmptyHeader, EmptyTitle } from "@Biz4kit/ui/components/empty";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { useState } from "react";

import { fmtDate } from "@/lib/money";
import { loopClient, loopKeys } from "@/lib/sale-loop-api";

import { NewReplyForm } from "./new-reply-form";
import { DocNo, ErrorLine, InvoiceStatus, Loading, Money, Page } from "./parts";

export function InvoicesList({ slug }: { slug: string }) {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const invoices = useQuery({
    queryFn: () => loopClient.invoices.list({ slug }),
    queryKey: loopKeys.invoices(slug),
  });
  const rows = [...(invoices.data ?? [])].toSorted((a, b) =>
    b.createdAt.localeCompare(a.createdAt)
  );
  return (
    <Page label="Invoices">
      <div className="flex items-center gap-2">
        <h2 className="text-title font-semibold">Invoices</h2>
        {invoices.data ? (
          <span className="text-caption text-muted-foreground">
            {invoices.data.length}
          </span>
        ) : null}
        <Button className="ml-auto" onClick={() => setOpen(true)}>
          <Plus />
          New reply
        </Button>
      </div>
      {invoices.isPending ? <Loading /> : null}
      {invoices.error ? <ErrorLine error={invoices.error} /> : null}
      {invoices.data?.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>Nothing matches.</EmptyTitle>
          </EmptyHeader>
        </Empty>
      ) : null}
      {rows.length ? (
        <ul className="rounded-control border-border divide-border divide-y border">
          {rows.map((inv) => (
            <li data-row key={inv.id}>
              <Link
                className="hover:bg-muted flex items-center gap-2 px-3 py-2"
                params={{ id: inv.id, slug }}
                to="/w/$slug/invoices/$id"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">
                    {inv.customerName}
                  </span>
                  <span className="text-caption text-muted-foreground flex flex-wrap items-center gap-1.5">
                    <DocNo value={inv.invNumber ?? inv.piNumber} />
                    <span>{fmtDate(inv.createdAt)}</span>
                  </span>
                </span>
                <span className="flex flex-col items-end gap-1">
                  <Money paise={inv.totalPaise} />
                  <InvoiceStatus status={inv.status} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      <Dialog onOpenChange={setOpen} open={open}>
        <DialogContent className="tab:max-w-lg max-h-svh overflow-y-auto">
          <DialogHeader>
            <DialogTitle>New reply</DialogTitle>
          </DialogHeader>
          <NewReplyForm
            onCancel={() => setOpen(false)}
            onCreated={(created) => {
              setOpen(false);
              void navigate({
                params: { id: created.id, slug },
                to: "/w/$slug/invoices/$id",
              });
            }}
            slug={slug}
          />
        </DialogContent>
      </Dialog>
    </Page>
  );
}
