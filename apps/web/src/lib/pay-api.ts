import type { AppRouterClient } from "@Biz4kit/api/routers/index";

import { client } from "@/utils/orpc";

// Public pay.* and approve.* procedures, typed from the API router.

type Api = AppRouterClient;
type Out<F extends (...args: never[]) => Promise<unknown>> = Awaited<
  ReturnType<F>
>;
type In<F extends (...args: never[]) => unknown> = Parameters<F>[0];

export type PublicInvoice = Out<Api["pay"]["get"]>;
export type Line = PublicInvoice["lines"][number];
export type Totals = PublicInvoice["totals"];
export type BusinessBrand = NonNullable<PublicInvoice["business"]["brand"]>;
export type SubmitProofInput = In<Api["pay"]["submitProof"]>;
export type PayMethod = SubmitProofInput["method"];
export type ProofFile = NonNullable<SubmitProofInput["file"]>;
export type ApproveInfo = Out<Api["approve"]["get"]>;
export type DecideResult = Out<Api["approve"]["decide"]>;
export type PayApi = Api["pay"];
export type ApproveApi = Api["approve"];

const contract: Pick<AppRouterClient, "approve" | "pay"> = client;

export const payClient: PayApi = {
  get: (input) => contract.pay.get(input),
  submitProof: (input) => contract.pay.submitProof(input),
};

export const approveClient: ApproveApi = {
  decide: (input) => contract.approve.decide(input),
  get: (input) => contract.approve.get(input),
};
