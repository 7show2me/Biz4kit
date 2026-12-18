// Types and a client for the sale loop procedures, derived from the API router.
import type { AppRouterClient } from "@Biz4kit/api/routers/index";

import { assetUrl } from "@/lib/catalog";
import { client, serverUrl } from "@/utils/orpc";

type Api = AppRouterClient;
type Out<F extends (...args: never[]) => Promise<unknown>> = Awaited<
  ReturnType<F>
>;
type In<F extends (...args: never[]) => unknown> = Parameters<F>[0];

export type Workspace = Out<Api["workspace"]["mine"]>[number];
export type Item = Out<Api["catalog"]["list"]>[number];
export type ItemInput = In<Api["catalog"]["save"]>;
export type CatalogInfo = Out<Api["catalog"]["info"]>;
export type ImportPreview = Out<Api["catalog"]["importPreview"]>;
export type ImportMapping = In<Api["catalog"]["import"]>["mapping"];
export type ImportResult = Out<Api["catalog"]["import"]>;
export type ShareMessage = Out<Api["catalog"]["shareMessage"]>;
export type Customer = Out<Api["customers"]["list"]>[number];
export type CustomerInput = In<Api["customers"]["save"]>;
export type ReplyInput = In<Api["replies"]["create"]>;
export type ReplyLineInput = ReplyInput["lines"][number];
export type ReplyCreated = Out<Api["replies"]["create"]>;
export type InvoiceSummary = Out<Api["invoices"]["list"]>[number];
export type InvoiceDetail = Out<Api["invoices"]["get"]>;
export type Line = InvoiceDetail["lines"][number];
export type DocSaveInput = In<Api["doc"]["save"]>;
export type DocComment = InvoiceDetail["comments"][number];
export type DocVersion = InvoiceDetail["versions"][number];
export type DocFile = Out<Api["doc"]["pdf"]>;
export type Totals = InvoiceDetail["totals"];
export type PaymentRow = InvoiceDetail["payments"][number];
export type PendingPayment = Out<Api["payments"]["pending"]>[number];
export type Proof = Out<Api["payments"]["proof"]>;
export type Approved = Out<Api["payments"]["approve"]>;
export type OutboxRow = Out<Api["outbox"]["list"]>[number];

export type LoopClient = Pick<
  Api,
  | "catalog"
  | "customers"
  | "doc"
  | "invoices"
  | "outbox"
  | "payments"
  | "replies"
  | "workspace"
>;

// Resolved on each call, so tests can mock this module and the real client is only
// read when a screen asks for data.
const raw = (): LoopClient => client;

// Photo paths from the API become full addresses on the API server.
const withUrls = <T extends { photoUrls: string[] }>(item: T): T => ({
  ...item,
  photoUrls: item.photoUrls.map((u) => assetUrl(u, serverUrl)),
});

export const loopClient: LoopClient = {
  catalog: {
    addPhoto: async (input) => withUrls(await raw().catalog.addPhoto(input)),
    import: (input) => raw().catalog.import(input),
    importPreview: (input) => raw().catalog.importPreview(input),
    info: (input) => raw().catalog.info(input),
    list: async (input) => {
      const items = await raw().catalog.list(input);
      return items.map((i) => withUrls(i));
    },
    removePhoto: async (input) =>
      withUrls(await raw().catalog.removePhoto(input)),
    reorder: (input) => raw().catalog.reorder(input),
    save: async (input) => withUrls(await raw().catalog.save(input)),
    shareMessage: (input) => raw().catalog.shareMessage(input),
    toggle: async (input) => withUrls(await raw().catalog.toggle(input)),
  },
  customers: {
    list: (input) => raw().customers.list(input),
    save: (input) => raw().customers.save(input),
  },
  doc: {
    comment: (input) => raw().doc.comment(input),
    pdf: (input) => raw().doc.pdf(input),
    save: (input) => raw().doc.save(input),
  },
  invoices: {
    get: (input) => raw().invoices.get(input),
    list: (input) => raw().invoices.list(input),
  },
  outbox: { list: (input) => raw().outbox.list(input) },
  payments: {
    approve: (input) => raw().payments.approve(input),
    pending: (input) => raw().payments.pending(input),
    proof: (input) => raw().payments.proof(input),
    reject: (input) => raw().payments.reject(input),
  },
  replies: { create: (input) => raw().replies.create(input) },
  workspace: {
    createDemo: (input) => raw().workspace.createDemo(input),
    mine: () => raw().workspace.mine(),
  },
};

// Query keys, one place, so a mutation can refresh the lists it changes.
export const loopKeys = {
  catalog: (slug: string) => ["loop", slug, "catalog"] as const,
  catalogInfo: (slug: string) => ["loop", slug, "catalog-info"] as const,
  customers: (slug: string) => ["loop", slug, "customers"] as const,
  invoice: (slug: string, id: string) =>
    ["loop", slug, "invoices", id] as const,
  invoices: (slug: string) => ["loop", slug, "invoices"] as const,
  outbox: (slug: string) => ["loop", slug, "outbox"] as const,
  pending: (slug: string) => ["loop", slug, "pending"] as const,
  workspaces: () => ["loop", "workspaces"] as const,
};
