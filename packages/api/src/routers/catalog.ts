// Catalog (WBS 2.1): owner procedures (all take `slug`) and the public page /c/<slug>.
import { randomUUID } from "node:crypto";

import { withCatalog } from "@Biz4kit/db";
import { catalogItem, customer } from "@Biz4kit/db/schema/index";
import { asc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";

import {
  IMPORT_FIELDS,
  MAX_ITEM_PHOTOS,
  parseCsv,
  planImport,
  suggestMapping,
} from "../biz/catalog";
import { fill } from "../biz/format";
import { T } from "../biz/templates";
import { MAX_PROOF_BYTES, photoTypeAllowed } from "../files";
import { publicProcedure, workspaceProcedure } from "../index";
import type { MemberRole } from "../index";
import { fail, linkOf, num, templateOf, workspaceRow } from "../loop";

const slug = z.string().min(1);
const id = z.uuid();
const paise = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const text = z.string().trim().max(500);
const optText = text.nullable().optional();
const csvText = z.string().min(1).max(MAX_PROOF_BYTES);
/** Rows per insert during CSV import (10 columns each, well under 65535 bind parameters). */
const IMPORT_CHUNK = 1000;

/** Who may change the catalog: Owner and Manager (prototype perms.js). Everyone in the workspace may read it. */
const CATALOG_WRITERS = new Set<MemberRole>(["owner", "manager"]);
const needCatalog = (role: MemberRole) => {
  if (!CATALOG_WRITERS.has(role)) {
    throw fail(
      "You do not have permission to change the catalog.",
      "FORBIDDEN"
    );
  }
};

const photoUrl = (wsId: string, photoId: string) =>
  `/files/catalog/${wsId}/${photoId}`;
const photoKey = (wsId: string, photoId: string) =>
  `catalog/${wsId}/${photoId}`;

const itemOut = (r: typeof catalogItem.$inferSelect, wsId: string) => ({
  id: r.id,
  name: r.name,
  pricePaise: Number(r.pricePaise),
  gstRate: num(r.gstRate),
  hsn: r.hsn,
  unit: r.unit,
  category: r.category,
  description: r.description,
  showPrice: r.showPrice,
  active: r.active,
  sort: r.sort,
  moq: r.moq,
  photos: r.photos,
  photoUrls: r.photos.map((p) => photoUrl(wsId, p)),
  tracked: r.tracked,
  model: r.model,
  modelNo: r.modelNo,
  cover: r.cover,
  coverMonths: r.coverMonths,
  trackBatch: r.trackBatch,
});

type ItemRow = typeof catalogItem.$inferSelect;
interface SerialInput {
  tracked?: boolean;
  model?: string | null;
  modelNo?: string | null;
  cover?: "warranty" | "guarantee" | null;
  coverMonths?: number | null;
  trackBatch?: boolean;
}

/** The D85 columns to write: only what the form sent; a cover needs its months. */
function serialValues(input: SerialInput, old: ItemRow | undefined) {
  const cover = input.cover === undefined ? old?.cover : input.cover;
  const months =
    input.coverMonths === undefined ? old?.coverMonths : input.coverMonths;
  if (cover && !months) {
    throw fail(`Enter how many months the ${cover} lasts.`, "BAD_REQUEST");
  }
  const out: Partial<typeof catalogItem.$inferInsert> = {};
  if (input.tracked !== undefined) {
    out.tracked = input.tracked;
  }
  if (input.model !== undefined) {
    out.model = input.model;
  }
  if (input.modelNo !== undefined) {
    out.modelNo = input.modelNo;
  }
  if (input.cover !== undefined) {
    out.cover = input.cover;
  }
  if (input.coverMonths !== undefined || input.cover === null) {
    out.coverMonths = cover ? (months ?? null) : null;
  }
  if (input.trackBatch !== undefined) {
    out.trackBatch = input.trackBatch;
  }
  return out;
}

const mappingIn = z.object(
  Object.fromEntries(
    IMPORT_FIELDS.map((f) => [f, z.number().int().min(0).max(200).optional()])
  ) as Record<(typeof IMPORT_FIELDS)[number], z.ZodOptional<z.ZodNumber>>
);

async function nextSort(tx: Parameters<Parameters<typeof withCatalog>[2]>[0]) {
  const [row] = await tx
    .select({ top: sql<number | null>`max(${catalogItem.sort})` })
    .from(catalogItem);
  return row?.top === null || row?.top === undefined ? 0 : row.top + 1;
}

export const catalogRouter = {
  // What the screens need to know about the workspace: whether serial / cover fields are on (D85).
  info: workspaceProcedure.input(z.object({ slug })).handler(({ context }) =>
    context.ws.run(async (tx) => {
      const ws = await workspaceRow(tx, context.ws.id);
      return {
        name: ws.name,
        serials: ws.modules.serials === true,
        canEdit: CATALOG_WRITERS.has(context.ws.role),
      };
    })
  ),

  list: workspaceProcedure.input(z.object({ slug })).handler(({ context }) =>
    context.ws.run(async (tx) => {
      const rows = await tx
        .select()
        .from(catalogItem)
        .orderBy(asc(catalogItem.sort), asc(catalogItem.name));
      return rows.map((r) => itemOut(r, context.ws.id));
    })
  ),

  save: workspaceProcedure
    .input(
      z.object({
        slug,
        id: id.optional(),
        name: text.min(1),
        pricePaise: paise,
        gstRate: z.number().min(0).max(100).nullable(),
        hsn: optText,
        unit: optText,
        category: optText,
        description: z.string().max(5000).nullable().optional(),
        showPrice: z.boolean(),
        // Minimum order quantity: a whole number of 1 or more, or none (D87).
        moq: z.number().int().min(1).max(1_000_000).nullable().optional(),
        // Serial, model and cover (D85): kept only when the workspace has the feature on.
        tracked: z.boolean().optional(),
        model: optText,
        modelNo: optText,
        cover: z.enum(["warranty", "guarantee"]).nullable().optional(),
        coverMonths: z.number().int().min(1).max(1200).nullable().optional(),
        trackBatch: z.boolean().optional(),
      })
    )
    .handler(({ context, input }) => {
      needCatalog(context.ws.role);
      return context.ws.run(async (tx) => {
        const ws = await workspaceRow(tx, context.ws.id);
        const found = input.id
          ? await tx
              .select()
              .from(catalogItem)
              .where(eq(catalogItem.id, input.id))
              .for("update")
          : [];
        const [old] = found;
        if (input.id && !old) {
          throw fail("Item not found.", "NOT_FOUND");
        }
        const values: Partial<typeof catalogItem.$inferInsert> = {
          name: input.name,
          pricePaise: BigInt(input.pricePaise),
          gstRate: input.gstRate === null ? null : String(input.gstRate),
          hsn: input.hsn ?? null,
          unit: input.unit ?? null,
          category: input.category ?? null,
          description: input.description ?? null,
          showPrice: input.showPrice,
        };
        if (input.moq !== undefined) {
          values.moq = input.moq;
        }
        if (ws.modules.serials === true) {
          Object.assign(values, serialValues(input, old));
        }
        const [row] = old
          ? await tx
              .update(catalogItem)
              .set(values)
              .where(eq(catalogItem.id, old.id))
              .returning()
          : await tx
              .insert(catalogItem)
              .values({
                ...values,
                name: input.name,
                pricePaise: BigInt(input.pricePaise),
                sort: await nextSort(tx),
              })
              .returning();
        if (!row) {
          throw fail("Item not found.", "NOT_FOUND");
        }
        return itemOut(row, context.ws.id);
      });
    }),

  // "On catalog" (active) and "Price shown" (showPrice), as the prototype's toggleItem.
  toggle: workspaceProcedure
    .input(z.object({ slug, id, field: z.enum(["active", "showPrice"]) }))
    .handler(({ context, input }) => {
      needCatalog(context.ws.role);
      return context.ws.run(async (tx) => {
        const [old] = await tx
          .select()
          .from(catalogItem)
          .where(eq(catalogItem.id, input.id))
          .for("update");
        if (!old) {
          throw fail("Item not found.", "NOT_FOUND");
        }
        const [row] = await tx
          .update(catalogItem)
          .set({ [input.field]: !old[input.field] })
          .where(eq(catalogItem.id, old.id))
          .returning();
        return itemOut(row ?? old, context.ws.id);
      });
    }),

  // Drag order = public page order. Ids from other workspaces are not visible and are ignored.
  reorder: workspaceProcedure
    .input(z.object({ slug, ids: z.array(id).max(5000) }))
    .handler(({ context, input }) => {
      needCatalog(context.ws.role);
      return context.ws.run(async (tx) => {
        if (input.ids.length > 0) {
          const order = sql.join(
            input.ids.map(
              (itemId, i) => sql`when ${itemId}::uuid then ${i + 1}::int`
            ),
            sql` `
          );
          await tx
            .update(catalogItem)
            .set({ sort: sql`case ${catalogItem.id} ${order} end` })
            .where(inArray(catalogItem.id, input.ids));
        }
        return { count: input.ids.length };
      });
    }),

  addPhoto: workspaceProcedure
    .input(
      z.object({
        slug,
        id,
        file: z.object({
          name: z.string().max(200),
          type: z.string().max(100),
          dataBase64: z.string().max(Math.ceil((MAX_PROOF_BYTES * 4) / 3) + 8),
        }),
      })
    )
    .handler(({ context, input }) => {
      needCatalog(context.ws.role);
      if (!photoTypeAllowed(input.file.type)) {
        throw fail("Photos must be PNG, JPEG, WebP or GIF images.");
      }
      const bytes = Buffer.from(input.file.dataBase64, "base64");
      if (bytes.length === 0 || bytes.length > MAX_PROOF_BYTES) {
        throw fail("The file must be 5 MB or smaller.");
      }
      return context.ws.run(async (tx) => {
        const [old] = await tx
          .select()
          .from(catalogItem)
          .where(eq(catalogItem.id, input.id))
          .for("update");
        if (!old) {
          throw fail("Item not found.", "NOT_FOUND");
        }
        if (old.photos.length >= MAX_ITEM_PHOTOS) {
          throw fail(
            `Up to ${MAX_ITEM_PHOTOS} photos per item. Remove one first.`
          );
        }
        const photoId = randomUUID();
        await context.files.put(
          photoKey(context.ws.id, photoId),
          new Uint8Array(bytes),
          input.file.type
        );
        const [row] = await tx
          .update(catalogItem)
          .set({ photos: [...old.photos, photoId] })
          .where(eq(catalogItem.id, old.id))
          .returning();
        return itemOut(row ?? old, context.ws.id);
      });
    }),

  removePhoto: workspaceProcedure
    .input(z.object({ slug, id, photoId: z.string().min(1).max(100) }))
    .handler(async ({ context, input }) => {
      needCatalog(context.ws.role);
      const out = await context.ws.run(async (tx) => {
        const [old] = await tx
          .select()
          .from(catalogItem)
          .where(eq(catalogItem.id, input.id))
          .for("update");
        if (!old) {
          throw fail("Item not found.", "NOT_FOUND");
        }
        if (!old.photos.includes(input.photoId)) {
          throw fail("Photo not found.", "NOT_FOUND");
        }
        const [row] = await tx
          .update(catalogItem)
          .set({ photos: old.photos.filter((p) => p !== input.photoId) })
          .where(eq(catalogItem.id, old.id))
          .returning();
        return itemOut(row ?? old, context.ws.id);
      });
      // Only after the commit: a rolled-back change must not leave the item pointing at a deleted file.
      await context.files.delete(photoKey(context.ws.id, input.photoId));
      return out;
    }),

  // Step 1 of CSV import: the header row, a suggested column for each field, a few sample rows.
  importPreview: workspaceProcedure
    .input(z.object({ slug, csvText }))
    .handler(({ context, input }) => {
      needCatalog(context.ws.role);
      const [head, ...rows] = parseCsv(input.csvText);
      if (!head || rows.length === 0) {
        throw fail("No item lines found.");
      }
      return {
        headers: head.cells,
        mapping: suggestMapping(head.cells),
        rowCount: rows.length,
        sample: rows.slice(0, 3).map((r) => r.cells),
      };
    }),

  // Step 2: the owner's column choices decide the fields. Good rows are added, bad rows reported by line.
  import: workspaceProcedure
    .input(z.object({ slug, csvText, mapping: mappingIn }))
    .handler(({ context, input }) => {
      needCatalog(context.ws.role);
      const [head, ...rows] = parseCsv(input.csvText);
      if (!head || rows.length === 0) {
        throw fail("No item lines found.");
      }
      return context.ws.run(async (tx) => {
        const existing = await tx
          .select({ name: catalogItem.name })
          .from(catalogItem);
        let plan: ReturnType<typeof planImport>;
        try {
          plan = planImport(
            rows,
            input.mapping,
            new Set(existing.map((e) => e.name.toLowerCase()))
          );
        } catch (error) {
          throw fail(error instanceof Error ? error.message : "Bad mapping.");
        }
        const start = await nextSort(tx);
        // In chunks: one insert of thousands of rows passes Postgres's 65535 bind-parameter limit.
        for (let at = 0; at < plan.items.length; at += IMPORT_CHUNK) {
          // oxlint-disable-next-line no-await-in-loop -- one transaction, one connection: chunks go one at a time
          await tx.insert(catalogItem).values(
            plan.items.slice(at, at + IMPORT_CHUNK).map((it, i) => ({
              name: it.name,
              pricePaise: BigInt(it.pricePaise),
              category: it.category,
              unit: it.unit,
              description: it.description,
              hsn: it.hsn,
              gstRate: it.gstRate === null ? null : String(it.gstRate),
              moq: it.moq,
              sort: start + at + i,
            }))
          );
        }
        return { added: plan.items.length, errors: plan.errors };
      });
    }),

  // The "Price list" ready message (template 1) for one customer, with the public catalog link.
  shareMessage: workspaceProcedure
    .input(z.object({ slug, customerId: id }))
    .handler(({ context, input }) =>
      context.ws.run(async (tx) => {
        const ws = await workspaceRow(tx, context.ws.id);
        const [cust] = await tx
          .select()
          .from(customer)
          .where(eq(customer.id, input.customerId));
        if (!cust) {
          throw fail("Customer not found.", "NOT_FOUND");
        }
        const template = await templateOf(tx, T.priceList);
        const link = linkOf(context.webUrl, `/c/${ws.slug}`);
        const vars = {
          business: ws.name,
          customer_first: cust.name.split(" ")[0] ?? "",
          link,
          sender: (context.ws.memberName ?? "").split(" ")[0] ?? "",
        };
        return {
          link,
          subject: fill(template.subject, vars),
          body: fill(template.body, vars),
        };
      })
    ),
};

// ---------- public page /c/<slug> ----------

export const catalogPublicRouter = {
  // No sign-in. Only what the page shows: a hidden price is never sent, a hidden item is not listed.
  get: publicProcedure
    .input(z.object({ slug }))
    .handler(async ({ context, input }) => {
      const out = await withCatalog(
        context.db,
        input.slug,
        async (tx, wsId) => {
          const ws = await workspaceRow(tx, wsId);
          const rows = await tx
            .select()
            .from(catalogItem)
            .where(eq(catalogItem.active, true))
            .orderBy(asc(catalogItem.sort), asc(catalogItem.name));
          const categories: string[] = [];
          for (const r of rows) {
            if (r.category && !categories.includes(r.category)) {
              categories.push(r.category);
            }
          }
          return {
            business: {
              name: ws.name,
              phone: ws.phone,
              address: ws.address,
              city: ws.city,
              brand: ws.brand,
            },
            categories,
            items: rows.map((r) => ({
              id: r.id,
              name: r.name,
              description: r.description,
              category: r.category,
              unit: r.unit,
              moq: r.moq,
              pricePaise: r.showPrice ? Number(r.pricePaise) : null,
              photos: r.photos.map((p) => photoUrl(wsId, p)),
            })),
          };
        }
      );
      if (!out) {
        throw fail("This page was not found.", "NOT_FOUND");
      }
      return out;
    }),
};
