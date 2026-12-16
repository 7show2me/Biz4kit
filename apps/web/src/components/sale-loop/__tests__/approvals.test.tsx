import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { loopClient } from "@/lib/sale-loop-api";
import type { PendingPayment } from "@/lib/sale-loop-api";
import { renderInRouter } from "@/test-utils";

import { Approvals } from "../approvals";

vi.mock("@/utils/orpc", () => ({ client: {} }));

const PAYMENT: PendingPayment = {
  amountPaise: 94_400,
  customerName: "Test Customer",
  hasProof: true,
  id: "p1",
  invoiceId: "inv1",
  method: "upi",
  piNumber: "PI-2026-0001",
  reference: "REF123",
  uploadedAt: "2026-12-16T10:00:00Z",
};

async function renderApprovals() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  await renderInRouter(
    <QueryClientProvider client={queryClient}>
      <Approvals slug="demo" />
    </QueryClientProvider>
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("approvals", () => {
  it("lists pending payments and approves one, then shows the INV number", async () => {
    vi.spyOn(loopClient.payments, "pending").mockResolvedValue([PAYMENT]);
    const approve = vi
      .spyOn(loopClient.payments, "approve")
      .mockResolvedValue({ invNumber: "INV-2026-0001", invoiceStatus: "paid" });
    const user = userEvent.setup();
    await renderApprovals();

    expect(await screen.findByText("PI-2026-0001")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Approve" }));

    await waitFor(() =>
      expect(approve).toHaveBeenCalledWith({ id: "p1", slug: "demo" })
    );
    const done = await screen.findByRole("list", { name: "Done today" });
    expect(within(done).getByText("INV-2026-0001")).toBeTruthy();
  });

  it("rejects only with a note", async () => {
    vi.spyOn(loopClient.payments, "pending").mockResolvedValue([PAYMENT]);
    const reject = vi
      .spyOn(loopClient.payments, "reject")
      .mockResolvedValue({ ok: true });
    const user = userEvent.setup();
    await renderApprovals();

    const button = await screen.findByRole("button", { name: "Reject" });
    expect(button.hasAttribute("disabled")).toBe(true);
    await user.type(
      screen.getByLabelText("Reject with a note"),
      "Amount does not match"
    );
    await user.click(button);
    await waitFor(() =>
      expect(reject).toHaveBeenCalledWith({
        id: "p1",
        note: "Amount does not match",
        slug: "demo",
      })
    );
  });

  it("shows the empty state when nothing waits", async () => {
    vi.spyOn(loopClient.payments, "pending").mockResolvedValue([]);
    await renderApprovals();
    expect(await screen.findByText("Nothing to approve")).toBeTruthy();
  });
});
