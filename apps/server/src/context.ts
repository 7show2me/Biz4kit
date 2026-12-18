import path from "node:path";

import type { Context as ApiContext } from "@Biz4kit/api/context";
import { localFileStore } from "@Biz4kit/api/files";
import type { Context as HonoContext } from "hono";

import { ENV } from "./env.server";
import { db, auth } from "./services";

export interface CreateContextOptions {
  context: HonoContext;
}

// Payment proofs and item photos on local disk until S3 (D31); apps/server/.data is git-ignored.
export const files = localFileStore(
  path.resolve(import.meta.dirname, "../.data")
);

export async function createContext({
  context,
}: CreateContextOptions): Promise<ApiContext> {
  const session = await auth.api.getSession({
    headers: context.req.raw.headers,
  });
  return {
    db,
    session,
    files,
    webUrl: ENV.CORS_ORIGIN,
  };
}

export type Context = Awaited<ReturnType<typeof createContext>>;
