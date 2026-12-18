import { docFromParts, renderDoc } from "@Biz4kit/api/biz/doc";
import { viewToPdf, pdfGlyphs, pdfTextRows } from "@Biz4kit/api/biz/doc-pdf";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { loopClient } from "@/lib/sale-loop-api";
import type { InvoiceDetail } from "@/lib/sale-loop-api";

import {
  DocEditor,
  buildDocInput,
  draftFromDetail,
  previewOf,
} from "../doc-editor";
import { DocViewRows } from "../doc-view";

vi.mock("@/utils/orpc", () => ({ client: {} }));

const lines = [
  { name: "Haircut", qty: 2, ratePaise: 50_000, gstRate: 18, hsn: "9997" },
  {
    name: "Wash and a very long description that must wrap inside the item column of the page",
    qty: 1,
    ratePaise: 20_050,
    gstRate: 18,
    hsn: null,
  },
];
const gst = {
  ws: { gstin: "27AAAAA0000A1Z5", stateCode: "27" },
  customer: { gstin: null, stateCode: "29" },
};
const header = {
  businessName: "Loop Salon (Pune)",
  customerName: "Test Customer",
  number: "PI-2627-0001",
  payBy: "2026-12-31",
};
const scope = "Two visits in January.\nBring the old receipt.";

const viewFor = (audience: "customer" | "owner") =>
  renderDoc(
    docFromParts({
      comments: [{ at: "x", author: "Asha", id: "c1", text: "Check" }],
      discountPaise: 5000,
      lines,
      scopeText: scope,
    }),
    { audience, customer: gst.customer, header, ws: gst.ws }
  );

const webRows = (container: HTMLElement) =>
  [...container.querySelectorAll("[data-row]")].map((r) =>
    [...r.querySelectorAll("[data-cell]")].map((c) => c.textContent ?? "")
  );

// WBS 2.3: the web page and the PDF show the same content.
describe("web and PDF render the same document", () => {
  it("has the same rows and cells (the PDF cannot draw the rupee sign, so it writes Rs.)", () => {
    const view = viewFor("customer");
    const { container } = render(<DocViewRows view={view} />);
    const pdf = pdfTextRows(viewToPdf(view));
    expect(pdf).toEqual(webRows(container).map((r) => r.map(pdfGlyphs)));
    expect(pdf.flat().join(" ")).toContain("Rs.");
    expect(pdf.flat().join(" ")).toContain("IGST 18%");
  });

  it("drops the team comments from both for the customer", () => {
    const view = viewFor("customer");
    const { container } = render(<DocViewRows view={view} />);
    expect(container.textContent).not.toContain("Asha");
    expect(pdfTextRows(viewToPdf(view)).flat().join(" ")).not.toContain("Asha");
  });
});

const detail = (over: Partial<InvoiceDetail> = {}): InvoiceDetail =>
  ({
    comments: [],
    customerName: "Test Customer",
    discountPaise: 0,
    editable: true,
    gst,
    header,
    id: "inv1",
    itemIds: [null, null],
    lines: lines.map((l) => ({
      ...l,
      amountPaise: Math.round(l.qty * l.ratePaise),
    })),
    scopeText: null,
    version: 1,
    versions: [],
    view: viewFor("owner"),
    ...over,
  }) as unknown as InvoiceDetail;

function renderEditor(wide: boolean, inv = detail()) {
  const onClose = vi.fn();
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <DocEditor inv={inv} onClose={onClose} slug="demo" wide={wide} />
    </QueryClientProvider>
  );
  return onClose;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("doc editor", () => {
  it("builds the save input: drops zero-quantity lines, rupees to paise", () => {
    const d = draftFromDetail(detail());
    d.lines = d.lines.map((l, i) => (i === 1 ? { ...l, qty: "0" } : l));
    d.discount = "50.5";
    d.scopeText = "  Scope  ";
    expect(buildDocInput("demo", "inv1", d)).toEqual({
      discountPaise: 5050,
      id: "inv1",
      lines: [
        {
          gstRate: 18,
          hsn: "9997",
          itemId: null,
          name: "Haircut",
          qty: 2,
          ratePaise: 50_000,
        },
      ],
      scopeText: "Scope",
      slug: "demo",
      version: 1,
    });
  });

  it("previews with the shared money rules (IGST for another state)", () => {
    const preview = previewOf(detail(), draftFromDetail(detail()));
    const labels = preview.rows.map((r) => r.cells[0]);
    expect(labels).toContain("IGST 18%");
    expect(labels).not.toContain("CGST 9%");
  });

  it("on a phone shows a form with a live preview and no block editing", async () => {
    renderEditor(false);
    expect(document.querySelector("[data-editor='form']")).not.toBeNull();
    expect(document.querySelector("[data-block]")).toBeNull();
    expect(screen.queryByText("Add scope text")).toBeNull();
    expect(screen.queryByText("Comments")).toBeNull();
    const user = userEvent.setup();
    const qty = screen.getByLabelText("Quantity of Haircut");
    await user.clear(qty);
    await user.type(qty, "3");
    const preview = document.querySelector("[data-doc]");
    expect(preview?.textContent).toContain("₹1,500");
  });

  it("on a desktop shows blocks, comments and versions", () => {
    renderEditor(
      true,
      detail({
        versions: [
          {
            by: "Asha",
            discountPaise: 0,
            lines: [],
            savedAt: "",
            scopeText: null,
            totalPaise: 100_000,
            version: 1,
          },
        ],
        version: 2,
      })
    );
    expect(document.querySelector("[data-editor='blocks']")).not.toBeNull();
    expect(screen.getByLabelText("Lines")).toBeTruthy();
    expect(screen.getByLabelText("Totals and GST")).toBeTruthy();
    expect(screen.getByLabelText("Comments")).toBeTruthy();
    expect(screen.getByText(/Version 1 ·/u)).toBeTruthy();
  });

  it("saves and closes", async () => {
    const save = vi
      .spyOn(loopClient.doc, "save")
      .mockResolvedValue({ totalPaise: 1, version: 2 });
    const onClose = renderEditor(false);
    await userEvent.setup().click(screen.getByText("Save as version 2"));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({ id: "inv1", slug: "demo" })
    );
  });
});
