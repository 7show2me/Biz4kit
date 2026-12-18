// Workspace and brand setup (WBS 1.4): the onboarding /new/* steps and the shell data.
import { randomUUID } from "node:crypto";

import { withWorkspace } from "@Biz4kit/db";
import { member, workspace } from "@Biz4kit/db/schema/index";
import { ORPCError } from "@orpc/server";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";

import { fill } from "../biz/format";
import {
  PREVIOUS_APPS,
  SLUG_MESSAGE,
  VERTICALS,
  checkBrand,
  checkGstin,
  checkHours,
  checkPrefixes,
  checkSlug,
  logoTypeOf,
  modulesFor,
} from "../biz/setup";
import { DEFAULT_TEMPLATES, T } from "../biz/templates";
import { MAX_PROOF_BYTES } from "../files";
import { protectedProcedure, workspaceProcedure } from "../index";
import type { WorkspaceScope } from "../index";
import { fail } from "../loop";

const slug = z.string().min(1);
const clean = (max: number) => z.string().trim().max(max);
const LOGO_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);

/** Merges keys into workspace.brand in one statement, so two saves cannot undo each other. */
const mergeBrand = (patch: Record<string, string>) =>
  sql`${workspace.brand} || ${JSON.stringify(patch)}::jsonb`;

const isUniqueViolation = (e: unknown): boolean => {
  const err = e as { code?: string; cause?: unknown } | null;
  return (
    err?.code === "23505" || (!!err?.cause && isUniqueViolation(err.cause))
  );
};

const needOwner = (ws: WorkspaceScope) => {
  if (ws.role !== "owner") {
    throw new ORPCError("FORBIDDEN", {
      message: "Only the Owner can change this.",
    });
  }
};

const rowOf = (scope: WorkspaceScope) =>
  scope.run(async (tx) => {
    const [ws] = await tx
      .select()
      .from(workspace)
      .where(eq(workspace.id, scope.id));
    if (!ws) {
      throw fail("Workspace not found.", "NOT_FOUND");
    }
    return ws;
  });

export const setupRouter = {
  /** Step 1: a workspace with the signed-in user as active Owner. Lite mode; closed until hours are set. */
  create: protectedProcedure
    .input(
      z.object({
        name: clean(100).min(1),
        slug: clean(63),
        vertical: z.enum(VERTICALS).optional(),
        previousApp: z.enum(PREVIOUS_APPS).optional(),
      })
    )
    .handler(async ({ context, input }) => {
      if (!checkSlug(input.slug)) {
        throw fail(SLUG_MESSAGE);
      }
      const wsId = randomUUID();
      const { user } = context.session;
      try {
        await withWorkspace(context.db, wsId, async (tx) => {
          await tx.insert(workspace).values({
            id: wsId,
            name: input.name,
            slug: input.slug,
            vertical: input.vertical ?? null,
            previousApp: input.previousApp ?? null,
            modules: modulesFor(input.vertical),
          });
          await tx.insert(member).values({
            userId: user.id,
            name: user.name || user.email,
            email: user.email,
            role: "owner",
            status: "active",
          });
        });
      } catch (error) {
        if (isUniqueViolation(error)) {
          throw fail("That link is taken. Pick another.", "CONFLICT");
        }
        throw error;
      }
      return { slug: input.slug };
    }),

  /** Everything the onboarding steps and the shell read, plus the caller's role. */
  get: workspaceProcedure
    .input(z.object({ slug }))
    .handler(async ({ context }) => {
      const ws = await rowOf(context.ws);
      const logo = ws.brand.logo
        ? await context.files.get(ws.brand.logo)
        : null;
      return {
        id: ws.id,
        slug: ws.slug,
        name: ws.name,
        role: context.ws.role,
        memberName: context.ws.memberName,
        vertical: ws.vertical,
        previousApp: ws.previousApp,
        phone: ws.phone,
        address: ws.address,
        city: ws.city,
        pin: ws.pin,
        state: ws.state,
        stateCode: ws.stateCode,
        gstin: ws.gstin,
        upi: ws.upi,
        terms: ws.terms,
        brand: {
          primary: ws.brand.primary ?? null,
          accent: ws.brand.accent ?? null,
        },
        logoUrl: logo
          ? `data:${logo.type};base64,${Buffer.from(logo.bytes).toString("base64")}`
          : null,
        numbering: ws.numbering,
        openingHours: ws.openingHours,
        modules: ws.modules,
      };
    }),

  /** Step 1 again: name, link, kind of business, previous app. */
  saveBasics: workspaceProcedure
    .input(
      z.object({
        slug,
        name: clean(100).min(1),
        newSlug: clean(63),
        vertical: z.enum(VERTICALS).optional(),
        previousApp: z.enum(PREVIOUS_APPS).optional(),
      })
    )
    .handler(async ({ context, input }) => {
      needOwner(context.ws);
      if (!checkSlug(input.newSlug)) {
        throw fail(SLUG_MESSAGE);
      }
      try {
        await context.ws.run(async (tx) => {
          const [ws] = await tx
            .select({
              vertical: workspace.vertical,
              modules: workspace.modules,
            })
            .from(workspace)
            .where(eq(workspace.id, context.ws.id));
          // A new kind of business brings its kit's serials default (D85).
          const kitChanged =
            input.vertical !== undefined && input.vertical !== ws?.vertical;
          await tx
            .update(workspace)
            .set({
              name: input.name,
              slug: input.newSlug,
              ...(input.vertical ? { vertical: input.vertical } : {}),
              ...(input.previousApp ? { previousApp: input.previousApp } : {}),
              ...(kitChanged
                ? {
                    modules: {
                      ...ws?.modules,
                      serials: modulesFor(input.vertical).serials,
                    },
                  }
                : {}),
            })
            .where(eq(workspace.id, context.ws.id));
        });
      } catch (error) {
        if (isUniqueViolation(error)) {
          throw fail("That link is taken. Pick another.", "CONFLICT");
        }
        throw error;
      }
      return { slug: input.newSlug };
    }),

  /** Step 2: two colours; white labels on the main colour must reach 4.5:1. */
  saveBrand: workspaceProcedure
    .input(z.object({ slug, primary: z.string(), accent: z.string() }))
    .handler(async ({ context, input }) => {
      needOwner(context.ws);
      const primary = input.primary.trim().toLowerCase();
      const accent = input.accent.trim().toLowerCase();
      const problem = checkBrand({ primary, accent });
      if (problem) {
        throw fail(problem);
      }
      await context.ws.run((tx) =>
        tx
          .update(workspace)
          .set({ brand: mergeBrand({ primary, accent }) })
          .where(eq(workspace.id, context.ws.id))
      );
      return { primary, accent };
    }),

  /** Step 2: the logo. Local-disk FileStore in dev (S3 later, D31). */
  uploadLogo: workspaceProcedure
    .input(
      z.object({
        slug,
        file: z.object({
          name: z.string().max(200),
          type: z.string().max(100),
          dataBase64: z.string().max(Math.ceil((MAX_PROOF_BYTES * 4) / 3) + 8),
        }),
      })
    )
    .handler(async ({ context, input }) => {
      needOwner(context.ws);
      if (!LOGO_TYPES.has(input.file.type)) {
        throw fail("The logo must be an image (PNG, JPEG or WebP).");
      }
      const bytes = Buffer.from(input.file.dataBase64, "base64");
      if (bytes.length === 0 || bytes.length > MAX_PROOF_BYTES) {
        throw fail("The logo must be 5 MB or smaller.");
      }
      // The stored type comes from the bytes, never from the browser.
      const type = logoTypeOf(bytes);
      if (type !== input.file.type) {
        throw fail("The logo must be an image (PNG, JPEG or WebP).");
      }
      const key = `logos/${context.ws.id}/${randomUUID()}`;
      await context.files.put(key, bytes, type);
      await context.ws.run((tx) =>
        tx
          .update(workspace)
          .set({ brand: mergeBrand({ logo: key }) })
          .where(eq(workspace.id, context.ws.id))
      );
      return { ok: true };
    }),

  /** Step 3: phone, address, GSTIN, UPI ID, PI- / INV- prefixes, terms. */
  saveDetails: workspaceProcedure
    .input(
      z.object({
        slug,
        phone: clean(30).optional(),
        address: clean(300).optional(),
        city: clean(100).optional(),
        pin: clean(10).optional(),
        state: clean(60).optional(),
        gstin: clean(15).optional(),
        upi: clean(100).optional(),
        PI_prefix: clean(10).optional(),
        INV_prefix: clean(10).optional(),
        terms: clean(5000).optional(),
      })
    )
    .handler(async ({ context, input }) => {
      needOwner(context.ws);
      const ws = await rowOf(context.ws);
      const set: Partial<typeof workspace.$inferInsert> = {};
      for (const k of [
        "phone",
        "address",
        "city",
        "pin",
        "state",
        "upi",
        "terms",
      ] as const) {
        if (input[k] !== undefined) {
          set[k] = input[k] || null;
        }
      }
      if (input.gstin !== undefined) {
        const gstin = input.gstin.toUpperCase();
        if (gstin && !checkGstin(gstin)) {
          throw fail(
            "That GSTIN does not look right (15 characters, e.g. 27AAKFG4821M1Z3)."
          );
        }
        set.gstin = gstin || null;
        set.stateCode = gstin ? gstin.slice(0, 2) : null;
      }
      if (input.PI_prefix !== undefined || input.INV_prefix !== undefined) {
        const next = checkPrefixes(
          input.PI_prefix ?? ws.numbering.PI.prefix,
          input.INV_prefix ?? ws.numbering.INV.prefix
        );
        if (!next) {
          throw fail(
            "A prefix is 1 to 6 letters, and the proforma and tax invoice prefixes must differ (separate series, D60)."
          );
        }
        set.numbering = { PI: { prefix: next.PI }, INV: { prefix: next.INV } };
      }
      await context.ws.run((tx) =>
        tx.update(workspace).set(set).where(eq(workspace.id, context.ws.id))
      );
      return { ok: true };
    }),

  /** Opening hours per weekday, up to two ranges a day; closed until set (D97, D99). */
  saveHours: workspaceProcedure
    .input(
      z.object({
        slug,
        hours: z.record(z.string(), z.array(z.tuple([z.string(), z.string()]))),
      })
    )
    .handler(async ({ context, input }) => {
      needOwner(context.ws);
      const hours = checkHours(input.hours);
      if (!hours) {
        throw fail(
          "Opening hours: up to two ranges a day as HH:MM, each ending after it starts, with no overlap."
        );
      }
      await context.ws.run((tx) =>
        tx
          .update(workspace)
          .set({ openingHours: hours })
          .where(eq(workspace.id, context.ws.id))
      );
      return { openingHours: hours };
    }),

  /** /new/done: the catalog link and the price-list message (ready message 1). */
  done: workspaceProcedure
    .input(z.object({ slug }))
    .handler(async ({ context }) => {
      const ws = await rowOf(context.ws);
      const link = `${ws.slug}.biz4kit.com`;
      const template = DEFAULT_TEMPLATES[T.priceList];
      // No customer is picked yet, so the greeting has no name.
      const priceListMessage = fill(template?.body, {
        customer_first: "",
        business: ws.name,
        link,
        sender: context.ws.memberName.split(" ")[0] ?? "",
      }).replace("Hi ,", "Hi,");
      return { catalogUrl: `https://${link}`, priceListMessage, name: ws.name };
    }),
};
