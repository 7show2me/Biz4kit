import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@Biz4kit/ui/components/dialog";
import { useQuery } from "@tanstack/react-query";

import { fmtDate } from "@/lib/money";
import { loopClient, loopKeys } from "@/lib/sale-loop-api";

import { ErrorLine, Loading } from "./parts";

// Dev-only view of the outbox (message table). No email is sent until BIZ-94.
export function OutboxPanel({
  onClose,
  slug,
}: {
  onClose: () => void;
  slug: string;
}) {
  const rows = useQuery({
    queryFn: () => loopClient.outbox.list({ slug }),
    queryKey: loopKeys.outbox(slug),
  });
  return (
    <Dialog onOpenChange={(open) => (open ? null : onClose())} open>
      <DialogContent className="tab:max-w-lg max-h-svh overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Outbox (dev only)</DialogTitle>
          <DialogDescription>
            Emails are not sent yet (BIZ-94). Each one is written here instead.
          </DialogDescription>
        </DialogHeader>
        {rows.isPending ? <Loading /> : null}
        {rows.error ? <ErrorLine error={rows.error} /> : null}
        {rows.data?.length === 0 ? (
          <p className="text-caption text-muted-foreground">Nothing yet.</p>
        ) : null}
        <ul className="flex flex-col gap-2">
          {rows.data?.map((m) => (
            <li className="rounded-control border-border border p-2" key={m.id}>
              <p className="font-medium">{m.subject}</p>
              <p className="text-caption text-muted-foreground">
                To {m.to} · {fmtDate(m.createdAt)}
              </p>
              <pre className="text-caption mt-1 font-sans whitespace-pre-wrap">
                {m.body}
              </pre>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
