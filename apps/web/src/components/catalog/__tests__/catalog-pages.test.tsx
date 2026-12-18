import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { CatalogApi, PublicCatalog } from "@/lib/catalog-api";

import { MenuPage } from "../menu-page";
import { PublicCatalogPage } from "../public-catalog";

vi.mock("@/utils/orpc", () => ({ client: {}, serverUrl: "" }));

const DATA: PublicCatalog = {
  business: {
    address: null,
    brand: {},
    city: "Pune",
    name: "Test Salon",
    phone: null,
  },
  categories: ["Hair", "Skin"],
  items: [
    {
      category: "Hair",
      description: "Wash and cut",
      id: "i1",
      moq: null,
      name: "Haircut",
      photos: [],
      pricePaise: 50_000,
      unit: "visit",
    },
    {
      category: "Hair",
      description: null,
      id: "i2",
      moq: 12,
      name: "Colour",
      photos: [],
      pricePaise: null,
      unit: "pcs",
    },
    {
      category: "Skin",
      description: null,
      id: "i3",
      moq: null,
      name: "Facial",
      photos: [],
      pricePaise: 90_000,
      unit: null,
    },
  ],
};

const api = (data: PublicCatalog = DATA): CatalogApi => ({
  get: () => Promise.resolve(data),
});

function wrap(ui: React.ReactNode) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>
  );
}

describe("public catalog page", () => {
  it("shows items by category, MOQ, and Request a quote instead of a hidden price", async () => {
    wrap(<PublicCatalogPage api={api()} slug="demo" />);
    expect(await screen.findByText("Haircut")).toBeTruthy();
    expect(screen.getByText("₹500")).toBeTruthy();
    expect(screen.getByText("Min. order 12 pcs")).toBeTruthy();
    expect(screen.getByText("Request a quote")).toBeTruthy();
    expect(screen.queryByText(/Colour.*₹/u)).toBeNull();
    expect(screen.getByText("Made with Biz4Kit")).toBeTruthy();
  });

  it("filters by category and by search", async () => {
    const user = userEvent.setup();
    wrap(<PublicCatalogPage api={api()} slug="demo" />);
    await screen.findByText("Haircut");
    await user.click(screen.getByRole("tab", { name: "Skin" }));
    expect(screen.queryByText("Haircut")).toBeNull();
    expect(screen.getByText("Facial")).toBeTruthy();
    await user.click(screen.getByRole("tab", { name: "All" }));
    await user.type(screen.getByLabelText("Search the catalog"), "wash");
    expect(screen.getByText("Haircut")).toBeTruthy();
    expect(screen.queryByText("Facial")).toBeNull();
  });

  it("says so when the link is not valid", async () => {
    wrap(
      <PublicCatalogPage
        api={{ get: () => Promise.reject(new Error("nope")) }}
        slug="x"
      />
    );
    expect(await screen.findByText("Page not found")).toBeTruthy();
  });
});

describe("PDF menu page", () => {
  it("lists the items in order with prices, and has no Biz4Kit footer", async () => {
    wrap(<MenuPage api={api()} slug="demo" />);
    expect(await screen.findByText("Haircut")).toBeTruthy();
    expect(screen.getByText("₹900")).toBeTruthy();
    expect(screen.getByText("Request a quote")).toBeTruthy();
    expect(screen.queryByText("Made with Biz4Kit")).toBeNull();
    expect(screen.getByRole("button", { name: /Save as PDF/u })).toBeTruthy();
  });
});
