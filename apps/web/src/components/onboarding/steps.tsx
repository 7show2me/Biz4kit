import {
  PREVIOUS_APPS,
  VERTICALS,
  WEEKDAYS,
  checkBrand,
  checkGstin,
  checkHours,
  checkPrefixes,
  checkSlug,
  slugify,
} from "@Biz4kit/api/biz/setup";
import { Button } from "@Biz4kit/ui/components/button";
import { Label } from "@Biz4kit/ui/components/label";
import { Textarea } from "@Biz4kit/ui/components/textarea";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowRight, Copy, Download, MessageCircle } from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import type { FormEvent, ReactNode } from "react";

import { ErrorLine, Field, Loading } from "@/components/sale-loop/parts";
import { bizTheme, readBase64 } from "@/lib/pay";
import { setupClient, setupKeys } from "@/lib/setup-api";
import type { Hours, WorkspaceInfo } from "@/lib/setup-api";
import { useWorkspace } from "@/lib/use-workspace";

const DAY_NAME: Record<(typeof WEEKDAYS)[number], string> = {
  fri: "Friday",
  mon: "Monday",
  sat: "Saturday",
  sun: "Sunday",
  thu: "Thursday",
  tue: "Tuesday",
  wed: "Wednesday",
};

const STEPS = ["Business", "Brand", "Details", "Done"] as const;

function Frame({
  children,
  step,
  title,
}: {
  children: ReactNode;
  step: number;
  title: string;
}) {
  return (
    <main className="tab:p-page bg-background mx-auto flex min-h-svh w-full max-w-2xl flex-col gap-4 p-4">
      <ol aria-label="Steps" className="text-caption flex gap-2">
        {STEPS.map((s, i) => (
          <li
            aria-current={i === step ? "step" : undefined}
            className={i === step ? "font-semibold" : "text-muted-foreground"}
            key={s}
          >
            {i + 1}. {s}
          </li>
        ))}
      </ol>
      <h1 className="text-heading font-serif font-semibold">{title}</h1>
      {children}
    </main>
  );
}

const Foot = ({ pending, label }: { label: string; pending: boolean }) => (
  <div className="mt-4 flex justify-end">
    <Button disabled={pending} type="submit">
      {label}
      <ArrowRight />
    </Button>
  </div>
);

// The saved workspace, or a line while it loads or fails.
function WithWorkspace({
  children,
  slug,
}: {
  children: (ws: WorkspaceInfo) => ReactNode;
  slug: string | undefined;
}) {
  const ws = useWorkspace(slug ?? "");
  if (!slug) {
    return <p>Start with step 1: your business name.</p>;
  }
  if (ws.isPending) {
    return <Loading />;
  }
  if (ws.error) {
    return <ErrorLine error={ws.error} />;
  }
  return <>{children(ws.data)}</>;
}

// ---------- step 1: business ----------

function WorkspaceForm({ ws }: { ws: WorkspaceInfo | null }) {
  const [name, setName] = useState(ws?.name ?? "");
  const [link, setLink] = useState(ws?.slug ?? "");
  const [edited, setEdited] = useState(Boolean(ws));
  const [vertical, setVertical] = useState<string>(ws?.vertical ?? "");
  const [app, setApp] = useState<string>(ws?.previousApp ?? "");
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const save = useMutation({
    mutationFn: () => {
      const v = VERTICALS.find((x) => x === vertical);
      const a = PREVIOUS_APPS.find((x) => x === app);
      return ws
        ? setupClient.saveBasics({
            name,
            newSlug: link,
            previousApp: a,
            slug: ws.slug,
            vertical: v,
          })
        : setupClient.create({ name, previousApp: a, slug: link, vertical: v });
    },
    onSuccess: async ({ slug }) => {
      await queryClient.invalidateQueries({ queryKey: ["setup"] });
      await navigate({ search: { w: slug }, to: "/new/brand" });
    },
  });
  const ok = checkSlug(link);
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (name.trim() && ok) {
      save.mutate();
    }
  };
  return (
    <Frame step={0} title="Set up your business">
      <form className="flex flex-col gap-4" noValidate onSubmit={onSubmit}>
        <Field
          autoComplete="organization"
          id="ob-name"
          label="Business name"
          onChange={(e) => {
            setName(e.target.value);
            if (!edited) {
              setLink(slugify(e.target.value));
            }
          }}
          required
          value={name}
        />
        <Field
          autoComplete="off"
          hint={
            ok || link === ""
              ? `${link || "your-name"}.biz4kit.com`
              : "Small letters, numbers and hyphens only. No hyphen at the start or end."
          }
          id="ob-slug"
          label="Your link"
          onChange={(e) => {
            setEdited(true);
            setLink(e.target.value.toLowerCase());
          }}
          spellCheck={false}
          value={link}
        />
        <fieldset className="flex flex-col gap-2">
          <legend className="text-caption font-medium">
            What kind of business is it?
          </legend>
          {VERTICALS.map((v) => (
            <label className="flex items-center gap-2" key={v}>
              <input
                checked={vertical === v}
                name="vertical"
                onChange={() => setVertical(v)}
                type="radio"
                value={v}
              />
              {v}
            </label>
          ))}
        </fieldset>
        <fieldset className="flex flex-col gap-2">
          <legend className="text-caption font-medium">
            Which app do you use today?
          </legend>
          {PREVIOUS_APPS.map((a) => (
            <label className="flex items-center gap-2" key={a}>
              <input
                checked={app === a}
                name="previousApp"
                onChange={() => setApp(a)}
                type="radio"
                value={a}
              />
              {a}
            </label>
          ))}
          <p className="text-caption text-muted-foreground">
            We show your old app&apos;s words once, as hints.
          </p>
        </fieldset>
        {save.error ? <ErrorLine error={save.error} /> : null}
        <Foot label={ws ? "Save" : "Create"} pending={save.isPending} />
      </form>
    </Frame>
  );
}

export function WorkspaceStep({ slug }: { slug: string | undefined }) {
  return slug ? (
    <WithWorkspace slug={slug}>
      {(ws) => <WorkspaceForm ws={ws} />}
    </WithWorkspace>
  ) : (
    <WorkspaceForm ws={null} />
  );
}

// ---------- step 2: brand ----------

const copy = (text: string) => navigator.clipboard.writeText(text);

function ColourField({
  id,
  label,
  onChange,
  value,
}: {
  id: string;
  label: string;
  onChange: (v: string) => void;
  value: string;
}) {
  return (
    <div className="flex items-end gap-2">
      <div className="flex-1">
        <Field
          id={id}
          label={label}
          onChange={(e) => onChange(e.target.value.trim().toLowerCase())}
          placeholder="#9f1239"
          spellCheck={false}
          value={value}
        />
      </div>
      <input
        aria-label={`${label} picker`}
        onChange={(e) => onChange(e.target.value)}
        type="color"
        value={/^#[0-9a-f]{6}$/iu.test(value) ? value : "#000000"}
      />
    </div>
  );
}

function BrandForm({ ws }: { ws: WorkspaceInfo }) {
  const [primary, setPrimary] = useState(ws.brand.primary ?? "");
  const [accent, setAccent] = useState(ws.brand.accent ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [fileProblem, setFileProblem] = useState("");
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const save = useMutation({
    mutationFn: async () => {
      await setupClient.saveBrand({ accent, primary, slug: ws.slug });
      if (file) {
        await setupClient.uploadLogo({
          file: {
            dataBase64: await readBase64(file),
            name: file.name,
            type: file.type,
          },
          slug: ws.slug,
        });
      }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["setup"] });
      await navigate({ search: { w: ws.slug }, to: "/new/details" });
    },
  });
  const problem = checkBrand({ accent, primary });
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!problem && !fileProblem) {
      save.mutate();
    }
  };
  return (
    <Frame step={1} title="Your brand">
      <form className="flex flex-col gap-4" noValidate onSubmit={onSubmit}>
        <div className="flex flex-col gap-1">
          <Label htmlFor="ob-logo">Logo (PNG, JPEG or WebP)</Label>
          <input
            accept="image/png,image/jpeg,image/webp"
            id="ob-logo"
            onChange={(e) => {
              const f = e.target.files?.[0] ?? null;
              setFile(f);
              setFileProblem(
                f && !/^image\/(?:png|jpeg|webp)$/u.test(f.type)
                  ? "Choose a PNG, JPEG or WebP image."
                  : ""
              );
            }}
            type="file"
          />
          {fileProblem ? (
            <p className="text-caption text-destructive" role="alert">
              {fileProblem}
            </p>
          ) : null}
        </div>
        <ColourField
          id="ob-primary"
          label="Main colour"
          onChange={setPrimary}
          value={primary}
        />
        <ColourField
          id="ob-accent"
          label="Highlight colour"
          onChange={setAccent}
          value={accent}
        />
        {primary && problem ? (
          <p className="text-caption text-destructive" role="alert">
            {problem}
          </p>
        ) : null}
        <section
          aria-label="Preview"
          className="rounded-card border-border p-card flex items-center gap-3 border"
          // oxlint-disable-next-line shadcn/no-inline-styles -- only the --biz* custom properties (D34)
          style={bizTheme({ accent, primary })}
        >
          <span className="rounded-control bg-biz text-biz-foreground px-3 py-1 font-semibold">
            {ws.name}
          </span>
          <span className="text-biz-accent">Request a quote</span>
        </section>
        {save.error ? <ErrorLine error={save.error} /> : null}
        <Foot label="Save and continue" pending={save.isPending} />
      </form>
    </Frame>
  );
}

export function BrandStep({ slug }: { slug: string | undefined }) {
  return (
    <WithWorkspace slug={slug}>{(ws) => <BrandForm ws={ws} />}</WithWorkspace>
  );
}

// ---------- step 3: details and opening hours ----------

type Day = (typeof WEEKDAYS)[number];
type Ranges = [string, string][];

const toHours = (draft: Record<Day, Ranges>): Hours => draft;

function HoursEditor({
  hours,
  onChange,
}: {
  hours: Record<Day, Ranges>;
  onChange: (h: Record<Day, Ranges>) => void;
}) {
  const setDay = (d: Day, ranges: Ranges) =>
    onChange({ ...hours, [d]: ranges });
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="text-caption font-medium">Opening hours</legend>
      <p className="text-caption text-muted-foreground">
        Closed until you set them. Add up to two ranges a day.
      </p>
      {WEEKDAYS.map((d) => {
        const ranges = hours[d];
        return (
          <div className="flex flex-wrap items-center gap-2" key={d}>
            <span className="w-24">{DAY_NAME[d]}</span>
            {ranges.length === 0 ? (
              <span className="text-muted-foreground">Closed</span>
            ) : null}
            {ranges.map(([from, to], i) => (
              <span className="flex items-center gap-1" key={`${d}-${i}`}>
                <input
                  title={`${DAY_NAME[d]} range ${i + 1} from`}
                  aria-label={`${DAY_NAME[d]} range ${i + 1} from`}
                  onChange={(e) =>
                    setDay(
                      d,
                      ranges.map((r, j) =>
                        j === i ? [e.target.value, r[1]] : r
                      )
                    )
                  }
                  type="time"
                  value={from}
                />
                –
                <input
                  title={`${DAY_NAME[d]} range ${i + 1} to`}
                  aria-label={`${DAY_NAME[d]} range ${i + 1} to`}
                  onChange={(e) =>
                    setDay(
                      d,
                      ranges.map((r, j) =>
                        j === i ? [r[0], e.target.value] : r
                      )
                    )
                  }
                  type="time"
                  value={to}
                />
                <Button
                  aria-label={`Remove ${DAY_NAME[d]} range ${i + 1}`}
                  onClick={() =>
                    setDay(
                      d,
                      ranges.filter((_, j) => j !== i)
                    )
                  }
                  size="sm"
                  type="button"
                  variant="ghost"
                >
                  Remove
                </Button>
              </span>
            ))}
            {ranges.length < 2 ? (
              <Button
                aria-label={`Add a range on ${DAY_NAME[d]}`}
                onClick={() => setDay(d, [...ranges, ["", ""]])}
                size="sm"
                type="button"
                variant="outline"
              >
                Add hours
              </Button>
            ) : null}
          </div>
        );
      })}
    </fieldset>
  );
}

function DetailsForm({ ws }: { ws: WorkspaceInfo }) {
  const [f, setF] = useState({
    address: ws.address ?? "",
    city: ws.city ?? "",
    gstin: ws.gstin ?? "",
    INV: ws.numbering.INV.prefix,
    phone: ws.phone ?? "",
    PI: ws.numbering.PI.prefix,
    pin: ws.pin ?? "",
    state: ws.state ?? "",
    terms: ws.terms ?? "",
    upi: ws.upi ?? "",
  });
  const [hours, setHours] = useState<Record<Day, Ranges>>(() => {
    const out = {} as Record<Day, Ranges>;
    for (const d of WEEKDAYS) {
      out[d] = (ws.openingHours[d] ?? []).map(([a, b]) => [a, b]);
    }
    return out;
  });
  const [problem, setProblem] = useState("");
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const set = (key: keyof typeof f, value: string) =>
    setF((x) => ({ ...x, [key]: value }));
  const save = useMutation({
    mutationFn: async () => {
      await setupClient.saveDetails({
        address: f.address,
        city: f.city,
        gstin: f.gstin,
        INV_prefix: f.INV,
        phone: f.phone,
        PI_prefix: f.PI,
        pin: f.pin,
        slug: ws.slug,
        state: f.state,
        terms: f.terms,
        upi: f.upi,
      });
      await setupClient.saveHours({ hours: toHours(hours), slug: ws.slug });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["setup"] });
      await navigate({ search: { w: ws.slug }, to: "/new/done" });
    },
  });
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const gstin = f.gstin.trim().toUpperCase();
    if (gstin && !checkGstin(gstin)) {
      setProblem(
        "That GSTIN does not look right (15 characters, e.g. 27AAKFG4821M1Z3)."
      );
      return;
    }
    if (!checkPrefixes(f.PI, f.INV)) {
      setProblem(
        "A prefix is 1 to 6 letters, and the proforma and tax invoice prefixes must differ."
      );
      return;
    }
    if (!checkHours(hours)) {
      setProblem(
        "Opening hours: each range must end after it starts, and ranges on a day must not overlap."
      );
      return;
    }
    setProblem("");
    save.mutate();
  };
  return (
    <Frame step={2} title="Business details">
      <form className="flex flex-col gap-4" noValidate onSubmit={onSubmit}>
        <Field
          autoComplete="tel"
          id="ob-phone"
          label="Phone"
          onChange={(e) => set("phone", e.target.value)}
          value={f.phone}
        />
        <Field
          id="ob-address"
          label="Address"
          onChange={(e) => set("address", e.target.value)}
          value={f.address}
        />
        <div className="grid grid-cols-3 gap-3">
          <Field
            id="ob-city"
            label="City"
            onChange={(e) => set("city", e.target.value)}
            value={f.city}
          />
          <Field
            id="ob-state"
            label="State"
            onChange={(e) => set("state", e.target.value)}
            value={f.state}
          />
          <Field
            id="ob-pin"
            label="PIN"
            onChange={(e) => set("pin", e.target.value)}
            value={f.pin}
          />
        </div>
        <Field
          hint="Optional. A GST number unlocks the GST fields."
          id="ob-gstin"
          label="GST number"
          onChange={(e) => set("gstin", e.target.value.toUpperCase())}
          spellCheck={false}
          value={f.gstin}
        />
        <Field
          id="ob-upi"
          label="UPI ID"
          onChange={(e) => set("upi", e.target.value.trim())}
          spellCheck={false}
          value={f.upi}
        />
        <div className="grid grid-cols-2 gap-3">
          <Field
            hint={`Example: ${f.PI || "PI"}-…`}
            id="ob-pi"
            label="Proforma prefix"
            onChange={(e) => set("PI", e.target.value.toUpperCase())}
            value={f.PI}
          />
          <Field
            hint={`Example: ${f.INV || "INV"}-…`}
            id="ob-inv"
            label="Tax invoice prefix"
            onChange={(e) => set("INV", e.target.value.toUpperCase())}
            value={f.INV}
          />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="ob-terms">Terms</Label>
          <Textarea
            id="ob-terms"
            onChange={(e) => set("terms", e.target.value)}
            rows={3}
            value={f.terms}
          />
        </div>
        <HoursEditor hours={hours} onChange={setHours} />
        {problem ? (
          <p className="text-caption text-destructive" role="alert">
            {problem}
          </p>
        ) : null}
        {save.error ? <ErrorLine error={save.error} /> : null}
        <Foot label="Save and continue" pending={save.isPending} />
      </form>
    </Frame>
  );
}

export function DetailsStep({ slug }: { slug: string | undefined }) {
  return (
    <WithWorkspace slug={slug}>{(ws) => <DetailsForm ws={ws} />}</WithWorkspace>
  );
}

// Up to two ranges a weekday; a day with none is closed, and every day starts closed (D97, D99).

// ---------- step 4: done ----------

function DoneView({ ws }: { ws: WorkspaceInfo }) {
  const info = useQuery({
    queryFn: () => setupClient.done({ slug: ws.slug }),
    queryKey: setupKeys.done(ws.slug),
  });
  const [qr, setQr] = useState<string | null>(null);
  const url = info.data?.catalogUrl;
  useEffect(() => {
    if (!url) {
      return;
    }
    let live = true;
    const draw = async () => {
      try {
        const data = await QRCode.toDataURL(url, { margin: 1, width: 320 });
        if (live) {
          setQr(data);
        }
      } catch {
        if (live) {
          setQr(null);
        }
      }
    };
    draw();
    return () => {
      live = false;
    };
  }, [url]);
  if (info.isPending) {
    return <Loading />;
  }
  if (info.error) {
    return <ErrorLine error={info.error} />;
  }
  const { catalogUrl, priceListMessage } = info.data;
  const share = `https://wa.me/?text=${encodeURIComponent(priceListMessage)}`;
  return (
    <Frame step={3} title="You're live">
      <p>Your catalog is ready. Send it to a customer now.</p>
      <div className="flex flex-col gap-1">
        <Label>Catalog link</Label>
        <div className="flex gap-2">
          <code className="border-border rounded-control flex-1 border p-2">
            {catalogUrl.replace("https://", "")}
          </code>
          <Button
            onClick={() => copy(catalogUrl)}
            type="button"
            variant="outline"
          >
            <Copy />
            Copy
          </Button>
        </div>
      </div>
      <div className="flex flex-col gap-1">
        <Label>Ready message</Label>
        <p className="rounded-control bg-muted p-3 whitespace-pre-line">
          {priceListMessage}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            // oxlint-disable-next-line jsx-a11y/control-has-associated-label -- the Button children are the label
            render={<a href={share} rel="noreferrer" target="_blank" />}
          >
            <MessageCircle />
            Share on WhatsApp
          </Button>
          <Button
            onClick={() => copy(priceListMessage)}
            type="button"
            variant="outline"
          >
            <Copy />
            Copy message
          </Button>
        </div>
      </div>
      {qr ? (
        <div className="flex flex-col items-start gap-2">
          <img
            alt={`QR code for ${catalogUrl}`}
            className="border-border rounded-card size-40 border"
            src={qr}
          />
          <Button
            // oxlint-disable-next-line jsx-a11y/control-has-associated-label -- the Button children are the label
            render={<a download={`${ws.slug}-qr.png`} href={qr} />}
            variant="outline"
          >
            <Download />
            Download QR
          </Button>
        </div>
      ) : null}
      <Button
        render={<Link params={{ slug: ws.slug }} to="/w/$slug" />}
        variant="ghost"
      >
        Go to Today
        <ArrowRight />
      </Button>
    </Frame>
  );
}

export function DoneStep({ slug }: { slug: string | undefined }) {
  return (
    <WithWorkspace slug={slug}>{(ws) => <DoneView ws={ws} />}</WithWorkspace>
  );
}
