// Types and a client for the workspace setup procedures (WBS 1.4), from the API router.
import type { AppRouterClient } from "@Biz4kit/api/routers/index";

import { client } from "@/utils/orpc";

type Api = AppRouterClient["setup"];
type Out<F extends (...args: never[]) => Promise<unknown>> = Awaited<
  ReturnType<F>
>;
type In<F extends (...args: never[]) => unknown> = Parameters<F>[0];

export type WorkspaceInfo = Out<Api["get"]>;
export type CreateInput = In<Api["create"]>;
export type BasicsInput = In<Api["saveBasics"]>;
export type DetailsInput = In<Api["saveDetails"]>;
export type DoneInfo = Out<Api["done"]>;
export type Hours = In<Api["saveHours"]>["hours"];

export type SetupClient = Api;

// Resolved on each call, so tests can mock this module and the real client is only
// read when a screen asks for data.
const raw = (): Api => client.setup;

export const setupClient: SetupClient = {
  create: (input) => raw().create(input),
  done: (input) => raw().done(input),
  get: (input) => raw().get(input),
  saveBasics: (input) => raw().saveBasics(input),
  saveBrand: (input) => raw().saveBrand(input),
  saveDetails: (input) => raw().saveDetails(input),
  saveHours: (input) => raw().saveHours(input),
  uploadLogo: (input) => raw().uploadLogo(input),
};

export const setupKeys = {
  done: (slug: string) => ["setup", slug, "done"] as const,
  workspace: (slug: string) => ["setup", slug, "workspace"] as const,
};
