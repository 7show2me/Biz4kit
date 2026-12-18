import type { RouterClient } from "@orpc/server";

import { protectedProcedure, publicProcedure } from "../index";
import { catalogPublicRouter, catalogRouter } from "./catalog";
import {
  customersRouter,
  docRouter,
  invoicesRouter,
  outboxRouter,
  paymentsRouter,
  repliesRouter,
  workspaceRouter,
} from "./owner";
import { approveRouter, payRouter } from "./public";
import { setupRouter } from "./setup";

export const appRouter = {
  healthCheck: publicProcedure.handler(() => "OK"),
  privateData: protectedProcedure.handler(({ context }) => ({
    message: "This is private",
    user: context.session?.user,
  })),
  workspace: workspaceRouter,
  setup: setupRouter,
  catalog: catalogRouter,
  catalogPublic: catalogPublicRouter,
  customers: customersRouter,
  replies: repliesRouter,
  invoices: invoicesRouter,
  doc: docRouter,
  payments: paymentsRouter,
  outbox: outboxRouter,
  pay: payRouter,
  approve: approveRouter,
};
export type AppRouter = typeof appRouter;
export type AppRouterClient = RouterClient<typeof appRouter>;
