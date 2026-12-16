import { withUser, withWorkspace } from "@Biz4kit/db";
import type { Transaction } from "@Biz4kit/db";
import { member, workspace } from "@Biz4kit/db/schema/index";
import { ORPCError, os } from "@orpc/server";
import { and, eq } from "drizzle-orm";

import type { Context } from "./context";

export const o = os.$context<Context>();

export const publicProcedure = o;

const requireAuth = o.middleware(({ context, next }) => {
  if (!context.session?.user) {
    throw new ORPCError("UNAUTHORIZED");
  }
  return next({
    context: {
      session: context.session,
    },
  });
});

export const protectedProcedure = publicProcedure.use(requireAuth);

export type MemberRole = "owner" | "manager" | "staff" | "accountant";

export interface WorkspaceScope {
  id: string;
  slug: string;
  memberId: string;
  memberName: string;
  role: MemberRole;
  /** Runs `fn` with RLS set to this workspace (withWorkspace). */
  run: <T>(fn: (tx: Transaction) => Promise<T>) => Promise<T>;
}

/**
 * Owner procedures take `slug`: the signed-in user's active membership in that
 * workspace is looked up (withUser), then handlers use `context.ws.run` for data.
 */
export const workspaceProcedure = protectedProcedure.use(
  async ({ context, next }, input: unknown) => {
    const slug = (input as { slug?: unknown } | null)?.slug;
    if (typeof slug !== "string" || !slug) {
      throw new ORPCError("BAD_REQUEST", { message: "slug is required" });
    }
    const userId = context.session.user.id;
    const [row] = await withUser(context.db, userId, (tx) =>
      tx
        .select({
          id: workspace.id,
          slug: workspace.slug,
          memberId: member.id,
          memberName: member.name,
          role: member.role,
        })
        .from(member)
        .innerJoin(workspace, eq(member.workspaceId, workspace.id))
        .where(
          and(
            eq(workspace.slug, slug),
            eq(member.userId, userId),
            eq(member.status, "active")
          )
        )
        .limit(1)
    );
    if (!row) {
      throw new ORPCError("FORBIDDEN", {
        message: "You are not a member of this workspace.",
      });
    }
    const { db } = context;
    const ws: WorkspaceScope = {
      ...row,
      run: (fn) => withWorkspace(db, row.id, fn),
    };
    return next({ context: { ws } });
  }
);
