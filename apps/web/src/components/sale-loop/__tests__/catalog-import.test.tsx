import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { loopClient } from "@/lib/sale-loop-api";
import { renderInRouter } from "@/test-utils";

import { CatalogImport, toMapping } from "../catalog-import";

vi.mock("@/utils/orpc", () => ({ client: {}, serverUrl: "" }));

afterEach(() => {
  vi.restoreAllMocks();
});

describe("toMapping", () => {
  it("keeps only the fields that have a column", () => {
    expect(toMapping({ category: "", name: "0", price: "2" })).toEqual({
      name: 0,
      price: 2,
    });
  });
});

describe("CatalogImport", () => {
  it("suggests the columns, lets the owner change them, then reports added and bad lines", async () => {
    const user = userEvent.setup();
    vi.spyOn(loopClient.catalog, "importPreview").mockResolvedValue({
      headers: ["Item Name", "Rate"],
      mapping: { name: 0, price: 1 },
      rowCount: 2,
      sample: [["Wax", "1200"]],
    });
    const run = vi.spyOn(loopClient.catalog, "import").mockResolvedValue({
      added: 1,
      errors: [{ line: 3, msg: "name is missing" }],
    });
    const queryClient = new QueryClient();
    await renderInRouter(
      <QueryClientProvider client={queryClient}>
        <CatalogImport slug="demo" />
      </QueryClientProvider>
    );
    await user.type(screen.getByLabelText("Or paste the lines"), "x");
    await user.click(screen.getByRole("button", { name: /Check file/u }));
    const price = (await screen.findByLabelText(
      "Price (rupees) (needed)"
    )) as HTMLSelectElement;
    expect(price.value).toBe("1");
    await user.click(screen.getByRole("button", { name: /Import 2 lines/u }));
    await waitFor(() => expect(run).toHaveBeenCalled());
    expect(run.mock.calls[0]?.[0].mapping).toEqual({ name: 0, price: 1 });
    expect(await screen.findByText("1 added, 1 not added")).toBeTruthy();
    expect(screen.getByText("Line 3: name is missing")).toBeTruthy();
  });
});
