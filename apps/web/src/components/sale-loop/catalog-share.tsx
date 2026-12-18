import { Button } from "@Biz4kit/ui/components/button";
import { Label } from "@Biz4kit/ui/components/label";
import { Textarea } from "@Biz4kit/ui/components/textarea";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  Copy,
  Download,
  ExternalLink,
  FileText,
  Share2,
  Store,
} from "lucide-react";
import { useState, useSyncExternalStore } from "react";

import { catalogUrl, qrSvg } from "@/lib/catalog";
import { loopClient, loopKeys } from "@/lib/sale-loop-api";

import { ErrorLine, SELECT } from "./parts";

// The address never changes while the page is open, so there is nothing to subscribe to.
const subscribeNever = () => () => null;

const copy = (text: string) => navigator.clipboard.writeText(text);

// "Your page" card (prototype catalog.js): the public link, a QR for the counter and the PDF menu.
export function YourPage({ slug }: { slug: string }) {
  // The browser address is only known on the client; the server render shows no link yet.
  const origin = useSyncExternalStore(
    subscribeNever,
    () => window.location.origin,
    () => ""
  );
  const url = origin ? catalogUrl(origin, slug) : "";
  const { data: qr } = useQuery({
    enabled: url !== "",
    queryFn: () => qrSvg(url),
    queryKey: ["catalog-qr", url],
  });

  const downloadQr = () => {
    if (!qr) {
      return;
    }
    const href = URL.createObjectURL(new Blob([qr], { type: "image/svg+xml" }));
    const a = document.createElement("a");
    a.href = href;
    a.download = `catalog-qr-${slug}.svg`;
    a.click();
    URL.revokeObjectURL(href);
  };

  return (
    <div className="rounded-card border-border bg-card p-card-sm flex flex-wrap items-center gap-3 border">
      <span className="size-control-lg rounded-control bg-secondary text-secondary-foreground flex shrink-0 items-center justify-center">
        <Store />
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-medium">Your page</p>
        <p className="text-code text-muted-foreground font-mono break-all">
          {url}
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          <Button onClick={() => copy(url)} size="sm" variant="outline">
            <Copy />
            Copy link
          </Button>
          <Button
            render={
              <a href={`/c/${slug}`} rel="noreferrer" target="_blank">
                <ExternalLink />
                Open page
              </a>
            }
            size="sm"
            variant="outline"
          />
          <Button
            render={
              <a href={`/c/${slug}/menu`} rel="noreferrer" target="_blank">
                <FileText />
                PDF menu
              </a>
            }
            size="sm"
            variant="outline"
          />
        </div>
      </div>
      {qr ? (
        <div className="flex flex-col items-center gap-1">
          <img
            alt="QR code for your catalog page"
            className="size-20"
            src={`data:image/svg+xml;utf8,${encodeURIComponent(qr)}`}
          />
          <Button onClick={downloadQr} size="sm" variant="ghost">
            <Download />
            QR
          </Button>
        </div>
      ) : null}
    </div>
  );
}

// "Share your price list": the ready message (template 1) for one customer, to copy into WhatsApp or SMS.
export function SharePanel({ slug }: { slug: string }) {
  const [customerId, setCustomerId] = useState("");
  const customers = useQuery({
    queryFn: () => loopClient.customers.list({ slug }),
    queryKey: loopKeys.customers(slug),
  });
  const message = useQuery({
    enabled: customerId !== "",
    queryFn: () => loopClient.catalog.shareMessage({ customerId, slug }),
    queryKey: [...loopKeys.catalog(slug), "share", customerId],
  });
  return (
    <div className="rounded-card border-border bg-card p-card-sm flex flex-col gap-3 border">
      <div className="flex flex-col gap-1">
        <Label htmlFor="share-to">Send to customer</Label>
        <select
          className={SELECT}
          id="share-to"
          onChange={(e) => setCustomerId(e.target.value)}
          value={customerId}
        >
          <option value="">Choose a customer</option>
          {customers.data?.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
      {message.error ? <ErrorLine error={message.error} /> : null}
      {message.data ? (
        <>
          <div className="flex flex-col gap-1">
            <Label htmlFor="share-body">Message</Label>
            <Textarea
              id="share-body"
              readOnly
              rows={4}
              value={message.data.body}
            />
          </div>
          <div className="flex gap-2">
            <Button onClick={() => copy(message.data.body)}>
              <Copy />
              Copy message
            </Button>
          </div>
        </>
      ) : null}
    </div>
  );
}

export function ShareToggle({
  onClick,
  open,
}: {
  onClick: () => void;
  open: boolean;
}) {
  return (
    <Button aria-expanded={open} onClick={onClick} variant="outline">
      <Share2 />
      Share price list
    </Button>
  );
}

export function ImportLink({ slug }: { slug: string }) {
  return (
    <Button
      render={<Link params={{ slug }} to="/w/$slug/catalog/import" />}
      variant="outline"
    >
      Import CSV
    </Button>
  );
}
