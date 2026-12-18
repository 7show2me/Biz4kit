import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { loopClient } from "@/lib/sale-loop-api";
import type { Customer, Item } from "@/lib/sale-loop-api";

import { NewReplyForm, buildReplyInput } from "../new-reply-form";

vi.mock("@/utils/orpc", () => ({ client: {} }));

const CUSTOMER: Customer = {
  email: null,
  gstin: null,
  id: "c1",
  name: "Test Customer",
  phone: "9000000001",
  stateCode: null,
};
const ITEM: Item = {
  active: true,
  category: "Hair",
  cover: null,
  coverMonths: null,
  description: "",
  gstRate: 18,
  hsn: "999721",
  id: "i1",
  model: null,
  modelNo: null,
  moq: null,
  name: "Sample cut",
  photoUrls: [],
  photos: [],
  pricePaise: 80_000,
  showPrice: true,
  sort: 0,
  trackBatch: false,
  tracked: false,
  unit: "visit",
};

function renderForm() {
  const onCreated = vi.fn();
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <NewReplyForm onCreated={onCreated} slug="demo" />
    </QueryClientProvider>
  );
  return onCreated;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("new reply form", () => {
  it("builds the replies.create input from the picked customer, lines and pay-by", async () => {
    vi.spyOn(loopClient.customers, "list").mockResolvedValue([CUSTOMER]);
    vi.spyOn(loopClient.catalog, "list").mockResolvedValue([ITEM]);
    const create = vi
      .spyOn(loopClient.replies, "create")
      .mockResolvedValue({ id: "inv1", piNumber: "PI-0001", token: "t" });
    const user = userEvent.setup();
    const onCreated = renderForm();

    await user.type(
      screen.getByRole("textbox", { name: "Customer name or phone" }),
      "Test"
    );
    await user.click(
      await screen.findByRole("button", { name: "Test Customer" })
    );
    await user.click(screen.getByRole("button", { name: /Sample cut/u }));
    const qty = screen.getByRole("textbox", { name: "Quantity of Sample cut" });
    await user.clear(qty);
    await user.type(qty, "2");
    await user.type(screen.getByLabelText("Pay by"), "2026-12-31");
    await user.click(screen.getByRole("button", { name: /Share and create/u }));

    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    expect(create).toHaveBeenCalledWith({
      customerId: "c1",
      lines: [
        {
          gstRate: 18,
          hsn: "999721",
          itemId: "i1",
          name: "Sample cut",
          qty: 2,
          ratePaise: 80_000,
        },
      ],
      payBy: "2026-12-31",
      slug: "demo",
    });
    await waitFor(() =>
      expect(onCreated).toHaveBeenCalledWith({
        id: "inv1",
        piNumber: "PI-0001",
        token: "t",
      })
    );
  });

  it("adds a customer for a new phone number before creating the reply", async () => {
    vi.spyOn(loopClient.customers, "list").mockResolvedValue([]);
    vi.spyOn(loopClient.catalog, "list").mockResolvedValue([ITEM]);
    const save = vi
      .spyOn(loopClient.customers, "save")
      .mockResolvedValue({ ...CUSTOMER, id: "c9", name: "New Person" });
    const create = vi
      .spyOn(loopClient.replies, "create")
      .mockResolvedValue({ id: "inv2", piNumber: "PI-0002", token: "t" });
    const user = userEvent.setup();
    renderForm();

    await user.type(
      screen.getByRole("textbox", { name: "Customer name or phone" }),
      "9000000009"
    );
    await user.type(
      screen.getByRole("textbox", { name: "New customer name" }),
      "New Person"
    );
    await user.click(
      await screen.findByRole("button", { name: /Sample cut/u })
    );
    await user.click(screen.getByRole("button", { name: /Share and create/u }));

    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    expect(save).toHaveBeenCalledWith({
      name: "New Person",
      phone: "9000000009",
      slug: "demo",
    });
    expect(create.mock.calls[0]?.[0]).toMatchObject({
      customerId: "c9",
      lines: [{ itemId: "i1", qty: 1, ratePaise: 80_000 }],
    });
    expect(create.mock.calls[0]?.[0]).not.toHaveProperty("payBy");
  });

  it("drops lines with quantity 0 and reads an any-amount line in rupees", () => {
    const input = buildReplyInput(
      "demo",
      "c1",
      [
        {
          gstRate: 18,
          hsn: "",
          itemId: "i1",
          key: "a",
          name: "A",
          qty: "0",
          rate: "800",
        },
        {
          gstRate: null,
          hsn: "",
          itemId: null,
          key: "b",
          name: "Visit",
          qty: "1",
          rate: "250.5",
        },
      ],
      ""
    );
    expect(input).toEqual({
      customerId: "c1",
      lines: [
        {
          gstRate: null,
          hsn: "",
          itemId: null,
          name: "Visit",
          qty: 1,
          ratePaise: 25_050,
        },
      ],
      slug: "demo",
    });
  });
});
