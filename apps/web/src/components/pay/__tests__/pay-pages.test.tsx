import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import type { ApproveApi, PayApi, PublicInvoice } from "@/lib/pay-api";

import { ApprovePage } from "../approve-page";
import { PayPage } from "../pay-page";

const wrap = (ui: ReactNode) =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      {ui}
    </QueryClientProvider>
  );

// Generated sample data, no real people.
const invoice = (over: Partial<PublicInvoice> = {}): PublicInvoice => ({
  business: {
    bank: { account: "000111222333", ifsc: "TEST0000001", name: "Test Bank" },
    brand: { accent: null, logo: null, primary: "#7c3aed" },
    name: "Glow Salon",
    upi: "glow@testupi",
  },
  customerName: "Riya Test",
  invNumber: null,
  lines: [
    {
      amountPaise: 100_000,
      gstRate: 18,
      hsn: "999721",
      name: "Haircut",
      qty: 1,
      ratePaise: 100_000,
    },
  ],
  openPaise: 118_000,
  paidPaise: 0,
  payBy: "2026-12-30",
  piNumber: "PI-0001",
  status: "awaiting",
  totals: {
    cgstPaise: 9000,
    igstPaise: 0,
    sgstPaise: 9000,
    subtotalPaise: 100_000,
    totalPaise: 118_000,
  },
  ...over,
});

const payApi = (inv: PublicInvoice): PayApi => ({
  get: vi.fn().mockResolvedValue(inv),
  submitProof: vi
    .fn()
    .mockResolvedValue({ paymentId: "p1", status: "pending" }),
});

describe("PayPage", () => {
  it("shows the business, totals and the UPI link for the open balance", async () => {
    wrap(<PayPage api={payApi(invoice())} token="tok" />);
    expect(await screen.findByText("Glow Salon")).toBeTruthy();
    expect(screen.getByText("CGST 9%")).toBeTruthy();
    const pay = screen.getByRole("link", { name: /Pay ₹1,180 by UPI/u });
    expect(pay.getAttribute("href")).toContain("am=1180.00");
    expect(screen.getByText("Bank transfer details")).toBeTruthy();
  });

  it("shows Waiting for approval after the proof is sent", async () => {
    const api = payApi(invoice());
    const user = userEvent.setup();
    wrap(<PayPage api={api} token="tok" />);
    await user.click(
      await screen.findByRole("button", { name: "I have paid" })
    );
    expect((screen.getByRole("spinbutton") as HTMLInputElement).value).toBe(
      "1180"
    );
    expect(
      screen.getByText(/Shown as received once Glow Salon confirms/u)
    ).toBeTruthy();
    const file = new File(["img"], "gpay.png", { type: "image/png" });
    await user.upload(screen.getByLabelText("Payment proof"), file);
    await user.type(screen.getByPlaceholderText("Optional"), "UTR123");
    await user.click(screen.getByRole("button", { name: "Send proof" }));

    expect(await screen.findByText("Waiting for approval")).toBeTruthy();
    expect(api.submitProof).toHaveBeenCalledWith(
      expect.objectContaining({
        amountPaise: 118_000,
        file: expect.objectContaining({ name: "gpay.png", type: "image/png" }),
        method: "upi",
        reference: "UTR123",
        token: "tok",
      })
    );
  });

  it("asks for a proof file before sending", async () => {
    const api = payApi(invoice());
    const user = userEvent.setup();
    wrap(<PayPage api={api} token="tok" />);
    await user.click(
      await screen.findByRole("button", { name: "I have paid" })
    );
    await user.click(screen.getByRole("button", { name: "Send proof" }));
    expect(screen.getByRole("alert").textContent).toMatch(/proof/u);
    expect(api.submitProof).not.toHaveBeenCalled();
  });

  it("shows the INV number when paid", async () => {
    const api = payApi(
      invoice({
        invNumber: "INV-0001",
        openPaise: 0,
        paidPaise: 118_000,
        status: "paid",
      })
    );
    wrap(<PayPage api={api} token="tok" />);
    expect(
      await screen.findByText(/already paid. Tax invoice INV-0001/u)
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "I have paid" })).toBeNull();
  });
});

const approval = {
  amountPaise: 118_000,
  businessName: "Glow Salon",
  customerName: "Riya Test",
  expired: false,
  method: "upi",
  piNumber: "PI-0001",
  reference: "UTR123",
  used: false,
};

describe("ApprovePage", () => {
  it("shows the expired state without buttons", async () => {
    const api: ApproveApi = {
      decide: vi.fn(),
      get: vi.fn().mockResolvedValue({ ...approval, expired: true }),
    };
    wrap(<ApprovePage api={api} token="t" />);
    expect(await screen.findByText("This link has expired")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Approve/u })).toBeNull();
  });

  it("shows the already-used state", async () => {
    const api: ApproveApi = {
      decide: vi.fn(),
      get: vi.fn().mockResolvedValue({ ...approval, used: true }),
    };
    wrap(<ApprovePage api={api} token="t" />);
    expect(await screen.findByText("Already decided")).toBeTruthy();
  });

  it("approves and shows the tax invoice number", async () => {
    const decide = vi
      .fn()
      .mockResolvedValue({ invNumber: "INV-0001", invoiceStatus: "paid" });
    const api: ApproveApi = {
      decide,
      get: vi.fn().mockResolvedValue(approval),
    };
    const user = userEvent.setup();
    wrap(<ApprovePage api={api} token="t" />);
    await user.click(
      await screen.findByRole("button", { name: "Approve ₹1,180" })
    );
    expect(await screen.findByText("Tax invoice INV-0001.")).toBeTruthy();
    expect(decide).toHaveBeenCalledWith({ decision: "approve", token: "t" });
  });
});
