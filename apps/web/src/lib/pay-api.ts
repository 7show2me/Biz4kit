import { client } from "@/utils/orpc";

// Public pay.* and approve.* procedures from the sale loop contract. Agent API builds the
// server side in parallel, so these types mirror the contract by hand for now.
// oxlint-disable-next-line eslint/no-warning-comments -- merge marker asked for by the sale loop brief
// TODO(merge): use AppRouterClient types directly

export interface Line {
  amountPaise: number;
  gstRate: number | null;
  hsn: string | null;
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

export interface BusinessBrand {
  accent?: string | null;
  logo?: string | null;
  primary?: string | null;
}

export interface PublicInvoice {
  business: {
    bank: { account: string; ifsc: string; name: string } | null;
    brand: BusinessBrand | null;
    name: string;
    upi: string | null;
  };
  customerName: string;
  invNumber: string | null;
  lines: Line[];
  openPaise: number;
  paidPaise: number;
  payBy: string | null;
  piNumber: string | null;
  status: string;
  totals: Totals;
}

export type PayMethod = "upi" | "bank" | "cash" | "card";

export interface ProofFile {
  dataBase64: string;
  name: string;
  type: string;
}

export interface SubmitProofInput {
  amountPaise: number;
  file?: ProofFile;
  method: PayMethod;
  reference?: string;
  token: string;
}

export interface ApproveInfo {
  amountPaise: number;
  businessName: string;
  customerName: string;
  expired: boolean;
  method: string;
  piNumber: string | null;
  reference: string | null;
  used: boolean;
}

export interface DecideResult {
  invNumber: string | null;
  invoiceStatus: string;
}

export interface PayApi {
  get: (input: { token: string }) => Promise<PublicInvoice>;
  submitProof: (
    input: SubmitProofInput
  ) => Promise<{ paymentId: string; status: "pending" }>;
}

export interface ApproveApi {
  decide: (input: {
    decision: "approve" | "reject";
    token: string;
  }) => Promise<DecideResult>;
  get: (input: { token: string }) => Promise<ApproveInfo>;
}

const contract = client as unknown as { approve: ApproveApi; pay: PayApi };

export const payClient: PayApi = {
  get: (input) => contract.pay.get(input),
  submitProof: (input) => contract.pay.submitProof(input),
};

export const approveClient: ApproveApi = {
  decide: (input) => contract.approve.decide(input),
  get: (input) => contract.approve.get(input),
};
