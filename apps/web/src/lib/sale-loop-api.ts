// Types and a typed client for the sale loop procedures (contract: wt/_briefs/contract.md).
// The server routers land in a parallel branch, so the calls go through `unknown` for now.
// oxlint-disable-next-line no-warning-comments -- merge marker, removed at merge time
// TODO(merge): use AppRouterClient types directly
import { client } from "@/utils/orpc";

export interface Workspace {
  id: string;
  name: string;
  role: string;
  slug: string;
}

export interface Item {
  active: boolean;
  category: string;
  description: string;
  gstRate: number | null;
  hsn: string;
  id: string;
  name: string;
  pricePaise: number;
  showPrice: boolean;
  unit: string;
}

export interface ItemInput {
  category: string;
  description: string;
  gstRate: number | null;
  hsn: string;
  id?: string;
  name: string;
  pricePaise: number;
  showPrice: boolean;
  slug: string;
  unit: string;
}

export interface Customer {
  email: string | null;
  gstin: string | null;
  id: string;
  name: string;
  phone: string | null;
  stateCode: string | null;
}

export interface CustomerInput {
  email?: string;
  gstin?: string;
  id?: string;
  name: string;
  phone?: string;
  slug: string;
  stateCode?: string;
}

export interface ReplyLineInput {
  gstRate: number | null;
  hsn: string;
  itemId: string | null;
  name: string;
  qty: number;
  ratePaise: number;
}

export interface ReplyInput {
  customerId: string;
  lines: ReplyLineInput[];
  payBy?: string;
  slug: string;
}

export interface ReplyCreated {
  id: string;
  piNumber: string;
  token: string;
}

export interface InvoiceSummary {
  createdAt: string;
  customerName: string;
  id: string;
  invNumber: string | null;
  paidPaise: number;
  piNumber: string | null;
  status: string;
  totalPaise: number;
}

export interface Line {
  amountPaise: number;
  gstRate: number | null;
  hsn: string;
  name: string;
  qty: number;
  ratePaise: number;
}

export interface Totals {
  cgstPaise: number;
  igstPaise: number;
  sgstPaise: number;
  subtotalPaise: number;
  totalPaise: number;
}

export interface PaymentRow {
  amountPaise: number;
  byCustomer: boolean;
  decidedAt: string | null;
  id: string;
  method: string;
  reference: string | null;
  status: string;
  uploadedAt: string;
}

export interface InvoiceDetail extends InvoiceSummary {
  lines: Line[];
  payBy: string | null;
  payPath: string;
  payments: PaymentRow[];
  totals: Totals;
}

export interface PendingPayment {
  amountPaise: number;
  customerName: string;
  hasProof: boolean;
  id: string;
  invoiceId: string;
  method: string;
  piNumber: string | null;
  reference: string | null;
  uploadedAt: string;
}

export interface Proof {
  dataBase64: string;
  name: string;
  type: string;
}

export interface Approved {
  invNumber: string | null;
  invoiceStatus: string;
}

export interface OutboxRow {
  body: string;
  createdAt: string;
  id: string;
  subject: string;
  to: string;
}

interface Slug {
  slug: string;
}

export interface LoopClient {
  catalog: {
    list: (input: Slug) => Promise<Item[]>;
    save: (input: ItemInput) => Promise<Item>;
  };
  customers: {
    list: (input: Slug) => Promise<Customer[]>;
    save: (input: CustomerInput) => Promise<Customer>;
  };
  invoices: {
    get: (input: Slug & { id: string }) => Promise<InvoiceDetail>;
    list: (input: Slug) => Promise<InvoiceSummary[]>;
  };
  outbox: { list: (input: Slug) => Promise<OutboxRow[]> };
  payments: {
    approve: (input: Slug & { id: string }) => Promise<Approved>;
    pending: (input: Slug) => Promise<PendingPayment[]>;
    proof: (input: Slug & { id: string }) => Promise<Proof>;
    reject: (
      input: Slug & { id: string; note: string }
    ) => Promise<{ ok: true }>;
  };
  replies: { create: (input: ReplyInput) => Promise<ReplyCreated> };
  workspace: {
    createDemo: (input: { name: string }) => Promise<{ slug: string }>;
    mine: () => Promise<Workspace[]>;
  };
}

// Resolved on each call, so tests can mock this module and the real client is only
// read when a screen asks for data.
const raw = () => client as unknown as LoopClient;

export const loopClient: LoopClient = {
  catalog: {
    list: (input) => raw().catalog.list(input),
    save: (input) => raw().catalog.save(input),
  },
  customers: {
    list: (input) => raw().customers.list(input),
    save: (input) => raw().customers.save(input),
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
  customers: (slug: string) => ["loop", slug, "customers"] as const,
  invoice: (slug: string, id: string) =>
    ["loop", slug, "invoices", id] as const,
  invoices: (slug: string) => ["loop", slug, "invoices"] as const,
  outbox: (slug: string) => ["loop", slug, "outbox"] as const,
  pending: (slug: string) => ["loop", slug, "pending"] as const,
  workspaces: () => ["loop", "workspaces"] as const,
};
