import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ChevronLeft,
  CircleAlert,
  CircleCheck,
  FileImage,
  Hourglass,
  ImageUp,
  Receipt,
  Smartphone,
} from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import type { FormEvent, ReactNode } from "react";

import { StatusPill } from "@/components/status-pill";
import {
  bizTheme,
  checkProofFile,
  firstName,
  fmtDate,
  inr,
  invoiceFamily,
  readBase64,
  taxLabels,
  upiLink,
} from "@/lib/pay";
import type { PayApi, PayMethod, PublicInvoice } from "@/lib/pay-api";

// Customer pay page (screen p-pay, design/app/js/screens/portal.js payPage). White label: the
// business's name and colours; Biz4Kit shows only as the footer line (D78).

const card = "rounded-card border border-customer-border bg-customer-surface";
const btn =
  "inline-flex min-h-touch w-full items-center justify-center gap-2 rounded-sm px-4 font-medium disabled:opacity-60";
const btnBiz = `${btn} bg-biz text-biz-foreground`;
const field =
  "min-h-touch w-full rounded-sm border border-customer-border bg-customer-surface px-3";

function Notice({
  icon,
  title,
  children,
}: {
  children: ReactNode;
  icon: ReactNode;
  title: string;
}) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center px-6 py-16 text-center">
      <span className="bg-biz-soft text-biz flex size-12 items-center justify-center rounded-full">
        {icon}
      </span>
      <h1 className="text-heading mt-4 font-bold">{title}</h1>
      <p className="text-customer-muted mt-2">{children}</p>
    </div>
  );
}

function Frame({
  inv,
  children,
}: {
  children: ReactNode;
  inv: PublicInvoice | null;
}) {
  const biz = inv?.business;
  return (
    <div
      className="font-customer bg-customer-page text-customer-text flex min-h-svh flex-col"
      // oxlint-disable-next-line shadcn/no-inline-styles -- only the --biz* custom properties (D34)
      style={bizTheme(biz?.brand ?? null)}
    >
      {biz ? (
        <header className="bg-customer-page border-customer-border sticky top-0 z-10 border-b">
          <div className="h-header mx-auto flex max-w-5xl items-center gap-3 px-4">
            {biz.brand?.logo ? (
              <img alt={biz.name} className="h-6 w-auto" src={biz.brand.logo} />
            ) : (
              <span className="text-title font-bold">{biz.name}</span>
            )}
          </div>
        </header>
      ) : null}
      <main className="flex-1">{children}</main>
      <p className="text-caption text-customer-muted py-6 text-center">
        Made with Biz4Kit
      </p>
    </div>
  );
}

function StatusOf({ value }: { value: string }) {
  const family = invoiceFamily(value);
  return family ? (
    <StatusPill family={family} value={value} />
  ) : (
    <span className="text-caption">{value}</span>
  );
}

function DocBlock({
  inv,
  number,
  status,
}: {
  inv: PublicInvoice;
  number: string;
  status: string;
}) {
  const t = inv.totals;
  const { half, whole } = taxLabels(inv.lines);
  const rows: [string, number][] = [
    ...inv.lines.map((l): [string, number] => [
      `${l.name}${l.qty > 1 ? ` × ${l.qty}` : ""}`,
      l.amountPaise,
    ]),
    ...(t.cgstPaise ? [[`CGST${half}`, t.cgstPaise] as [string, number]] : []),
    ...(t.sgstPaise ? [[`SGST${half}`, t.sgstPaise] as [string, number]] : []),
    ...(t.igstPaise ? [[`IGST${whole}`, t.igstPaise] as [string, number]] : []),
  ];
  const when =
    inv.payBy && !inv.invNumber ? `Pay by ${fmtDate(inv.payBy)}` : "";
  const { bank } = inv.business;
  return (
    <>
      <div>
        <p className="text-label text-customer-muted tracking-wider uppercase">
          {inv.invNumber ? "Tax invoice" : "Proforma invoice"} {number}
        </p>
        <p className="text-money-lg font-mono" data-total>
          {inr(t.totalPaise)}
        </p>
        <p className="text-caption text-customer-muted">
          {[when, inv.customerName].filter(Boolean).join(" · ")}
        </p>
        <div className="mt-1.5">
          <StatusOf value={status} />
        </div>
      </div>
      <div className={`${card} space-y-1 p-4`}>
        {rows.map(([label, amount]) => (
          <div className="flex gap-3" key={label}>
            <span className="text-customer-muted">{label}</span>
            <span className="ml-auto font-mono">{inr(amount)}</span>
          </div>
        ))}
        <div className="border-customer-border flex border-t pt-2 font-semibold">
          <span>Total</span>
          <span className="ml-auto font-mono">{inr(t.totalPaise)}</span>
        </div>
        {inv.paidPaise ? (
          <>
            <div className="flex">
              <span className="text-customer-muted">Paid</span>
              <span className="ml-auto font-mono">{inr(inv.paidPaise)}</span>
            </div>
            <div className="flex font-semibold">
              <span>Open</span>
              <span className="ml-auto font-mono" data-open>
                {inr(inv.openPaise)}
              </span>
            </div>
          </>
        ) : null}
      </div>
      {bank?.account ? (
        <details className={`${card} p-4`}>
          <summary className="cursor-pointer font-medium">
            Bank transfer details
          </summary>
          <p className="text-customer-muted mt-1">
            {inv.business.name} · A/c{" "}
            <span className="font-mono">{bank.account}</span> · IFSC{" "}
            <span className="font-mono">{bank.ifsc}</span>
          </p>
        </details>
      ) : null}
    </>
  );
}

function PayActions({
  inv,
  number,
  onPaid,
}: {
  inv: PublicInvoice;
  number: string;
  onPaid: () => void;
}) {
  const { upi } = inv.business;
  const link = upi
    ? upiLink({
        amountPaise: inv.openPaise,
        name: inv.business.name,
        note: number,
        upi,
      })
    : null;
  const [qr, setQr] = useState<string | null>(null);
  useEffect(() => {
    if (!link) {
      return;
    }
    let live = true;
    const draw = async () => {
      try {
        const svg = await QRCode.toString(link, { margin: 0, type: "svg" });
        if (live) {
          setQr(`data:image/svg+xml;utf8,${encodeURIComponent(svg)}`);
        }
      } catch {
        setQr(null);
      }
    };
    draw();
    return () => {
      live = false;
    };
  }, [link]);

  return (
    <>
      {link && upi ? (
        <>
          <a className={btnBiz} href={link}>
            <Smartphone className="size-icon" />
            Pay {inr(inv.openPaise)} by UPI
          </a>
          <p className="text-caption text-customer-muted text-center">
            Opens GPay, PhonePe, Paytm or any UPI app
          </p>
          <div className={`${card} flex items-center gap-4 p-4`}>
            <div className="w-28 shrink-0">
              {qr ? (
                <img alt={`UPI QR code for ${upi}`} className="w-28" src={qr} />
              ) : null}
            </div>
            <div className="min-w-0">
              <p className="font-semibold">Or scan</p>
              <p className="font-mono break-all">{upi}</p>
              <button
                className="text-caption text-biz mt-1 underline"
                onClick={() => navigator.clipboard?.writeText(upi)}
                type="button"
              >
                Copy UPI ID
              </button>
            </div>
          </div>
        </>
      ) : null}
      <button
        className={`${btn} border-biz text-biz border-2`}
        onClick={onPaid}
        type="button"
      >
        I have paid
      </button>
    </>
  );
}

function ProofForm({
  api,
  inv,
  token,
  onSent,
}: {
  api: PayApi;
  inv: PublicInvoice;
  onSent: (amountPaise: number) => void;
  token: string;
}) {
  const queryClient = useQueryClient();
  const [amount, setAmount] = useState(String(inv.openPaise / 100));
  const [method, setMethod] = useState<PayMethod>("upi");
  const [reference, setReference] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);

  const send = useMutation({
    mutationFn: async (amountPaise: number) => {
      const proof = file
        ? {
            dataBase64: await readBase64(file),
            name: file.name,
            type: file.type,
          }
        : undefined;
      await api.submitProof({
        amountPaise,
        file: proof,
        method,
        reference: reference.trim() || undefined,
        token,
      });
      return amountPaise;
    },
    onError: (e) => setError(e.message),
    onSuccess: (amountPaise) => {
      onSent(amountPaise);
      queryClient.invalidateQueries({ queryKey: ["pay", token] });
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const amountPaise = Math.round(Number(amount) * 100);
    if (!(amountPaise > 0)) {
      setError("Enter the amount received.");
      return;
    }
    if (amountPaise > inv.openPaise) {
      setError(
        `That is more than is still open (${inr(inv.openPaise)}). Overpayments are not accepted.`
      );
      return;
    }
    if (!file) {
      setError(
        `Attach the ${method === "upi" ? "UPI" : "Bank transfer"} screenshot or receipt as proof.`
      );
      return;
    }
    setError(null);
    send.mutate(amountPaise);
  };

  return (
    <form className="space-y-3" noValidate onSubmit={submit}>
      <h1 className="text-heading font-bold">Upload your payment proof</h1>
      <p className="text-caption text-customer-muted">
        A screenshot or PDF from your UPI or bank app.
      </p>
      <div className="grid grid-cols-2 gap-2">
        <label className="block">
          <span className="text-label mb-1 block font-medium">Amount paid</span>
          <input
            className={`${field} font-mono`}
            inputMode="decimal"
            min={1}
            name="amount"
            onChange={(e) => setAmount(e.target.value)}
            type="number"
            value={amount}
          />
        </label>
        <label className="block">
          <span className="text-label mb-1 block font-medium">
            Reference (UTR)
          </span>
          <input
            className={field}
            name="reference"
            onChange={(e) => setReference(e.target.value)}
            placeholder="Optional"
            value={reference}
          />
        </label>
      </div>
      <fieldset>
        <legend className="text-label mb-1 font-medium">Paid by</legend>
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              ["upi", "UPI"],
              ["bank", "Bank transfer"],
            ] as const
          ).map(([value, label]) => (
            <label
              className={`${field} flex items-center gap-2 ${method === value ? "border-biz" : ""}`}
              key={value}
            >
              <input
                checked={method === value}
                name="method"
                onChange={() => setMethod(value)}
                type="radio"
                value={value}
              />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="rounded-card border-customer-border text-customer-muted flex h-40 cursor-pointer flex-col items-center justify-center gap-1 border-2 border-dashed">
        <ImageUp />
        <span>Tap to choose a file</span>
        <input
          accept="image/*,application/pdf"
          aria-label="Payment proof"
          className="sr-only"
          name="proof"
          onChange={(e) => {
            const f = e.target.files?.[0] ?? null;
            const bad = f ? checkProofFile(f) : null;
            setError(bad);
            setFile(bad ? null : f);
          }}
          type="file"
        />
      </label>
      <div className={`${field} flex items-center gap-2`}>
        <FileImage className="size-icon text-biz" />
        <span className="text-customer-muted truncate">
          {file ? file.name : "No file chosen"}
        </span>
      </div>
      {error ? (
        <p className="text-destructive text-caption" role="alert">
          {error}
        </p>
      ) : null}
      <button className={btnBiz} disabled={send.isPending} type="submit">
        Send proof
      </button>
      <div className="bg-biz-soft flex gap-2 rounded-sm p-3">
        <Hourglass className="size-icon text-biz shrink-0" />
        <span>
          Shown as received once {inv.business.name} confirms. You will get a
          receipt.
        </span>
      </div>
    </form>
  );
}

function PayBody({
  api,
  inv,
  token,
}: {
  api: PayApi;
  inv: PublicInvoice;
  token: string;
}) {
  const [step, setStep] = useState<"invoice" | "proof">("invoice");
  const [sent, setSent] = useState<number | null>(null);
  const biz = inv.business;
  const number = inv.invNumber ?? inv.piNumber ?? "Draft";

  if (inv.status === "expired") {
    return (
      <Notice icon={<CircleAlert />} title="This price is no longer valid">
        <span data-reason>
          {firstName(inv.customerName)}, the price {number} from {biz.name}{" "}
          expired on {fmtDate(inv.payBy)}, so it cannot be paid. Request a new
          quote and we will send one.
        </span>
      </Notice>
    );
  }

  if (step === "proof" && sent === null && inv.openPaise > 0) {
    return (
      <div className="mx-auto max-w-xl px-4 py-5">
        <button
          className="text-customer-muted mb-3 inline-flex items-center gap-1"
          onClick={() => setStep("invoice")}
          type="button"
        >
          <ChevronLeft className="size-icon-sm" />
          Back to the invoice
        </button>
        <ProofForm
          api={api}
          inv={inv}
          onSent={(amount) => {
            setSent(amount);
            setStep("invoice");
          }}
          token={token}
        />
      </div>
    );
  }

  let side: ReactNode;
  if (inv.status === "paid") {
    side = (
      <div className={`${card} flex gap-2 p-4`} data-reason>
        <CircleCheck className="size-icon text-success shrink-0" />
        <span>
          This invoice is already paid.
          {inv.invNumber ? ` Tax invoice ${inv.invNumber}.` : ""}
        </span>
      </div>
    );
  } else if (sent !== null || inv.status === "pending") {
    side = (
      <>
        <div className="bg-biz-soft flex gap-2 rounded-sm p-3" data-waiting>
          <Hourglass className="size-icon text-biz shrink-0" />
          <span>
            {sent === null
              ? `Waiting for ${biz.name} to confirm. You will get a receipt.`
              : `${inr(sent)} sent: waiting for ${biz.name} to confirm. You will get a receipt.`}
          </span>
        </div>
        <p className="text-caption text-customer-muted">
          Nothing more to pay while {biz.name} checks your payment.
        </p>
      </>
    );
  } else if (inv.openPaise > 0) {
    side = (
      <PayActions inv={inv} number={number} onPaid={() => setStep("proof")} />
    );
  }

  const status = sent === null ? inv.status : "pending";
  return (
    <div className="web:flex-row mx-auto flex max-w-5xl flex-col gap-6 px-4 py-5">
      <div className="min-w-0 flex-1 space-y-3">
        <DocBlock inv={inv} number={number} status={status} />
      </div>
      <div className="web:w-aside web:shrink-0 space-y-3" data-pay>
        {side}
      </div>
    </div>
  );
}

export function PayPage({ api, token }: { api: PayApi; token: string }) {
  const query = useQuery({
    queryFn: () => api.get({ token }),
    queryKey: ["pay", token],
    retry: false,
  });
  const inv = query.data;

  if (query.isPending) {
    return <Frame inv={null}>{null}</Frame>;
  }
  if (!inv) {
    return (
      <Frame inv={null}>
        <Notice icon={<Receipt />} title="Nothing to pay">
          There is no invoice here.
        </Notice>
      </Frame>
    );
  }
  return (
    <Frame inv={inv}>
      <PayBody api={api} inv={inv} token={token} />
    </Frame>
  );
}
