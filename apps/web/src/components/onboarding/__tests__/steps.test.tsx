import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { setupClient } from "@/lib/setup-api";
import type { WorkspaceInfo } from "@/lib/setup-api";
import { shellDataOf } from "@/lib/shell-data";
import { renderInRouter } from "@/test-utils";

import { BrandStep, DetailsStep, WorkspaceStep } from "../steps";

vi.mock("@/utils/orpc", () => ({ client: {} }));

const WS: WorkspaceInfo = {
  address: null,
  brand: { accent: null, primary: null },
  city: null,
  gstin: null,
  id: "w1",
  logoUrl: null,
  memberName: "Test Owner",
  modules: { board: false, customers: false, jobs: false, serials: true },
  name: "Test Biz",
  numbering: { INV: { prefix: "INV" }, PI: { prefix: "PI" } },
  openingHours: {},
  phone: null,
  pin: null,
  previousApp: null,
  role: "owner",
  slug: "test-biz",
  state: null,
  stateCode: null,
  terms: null,
  upi: null,
  vertical: null,
};

const wrap = (ui: React.ReactNode) =>
  renderInRouter(
    <QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>
  );

afterEach(() => {
  vi.restoreAllMocks();
});

describe("shellDataOf", () => {
  it("reads name, logo, role and modules from the saved workspace", () => {
    const data = shellDataOf({ ...WS, logoUrl: "data:image/png;base64,AA==" });
    expect(data.workspace).toEqual({
      logoUrl: "data:image/png;base64,AA==",
      name: "Test Biz",
      slug: "test-biz",
    });
    expect(data.role).toBe("owner");
    expect(data.modules).toEqual({
      board: false,
      customers: false,
      jobs: false,
      serials: true,
    });
    expect(data.user.name).toBe("Test Owner");
  });
});

describe("WorkspaceStep", () => {
  it("suggests the link from the name and creates the workspace", async () => {
    const create = vi
      .spyOn(setupClient, "create")
      .mockResolvedValue({ slug: "glow-salon" });
    const user = userEvent.setup();
    await wrap(<WorkspaceStep slug={undefined} />);
    await user.type(screen.getByLabelText("Business name"), "Glow Salon");
    expect((screen.getByLabelText("Your link") as HTMLInputElement).value).toBe(
      "glow-salon"
    );
    await user.click(screen.getByRole("radio", { name: "Salon or spa" }));
    await user.click(screen.getByRole("radio", { name: "Excel" }));
    await user.click(screen.getByRole("button", { name: /Create/u }));
    await waitFor(() => expect(create).toHaveBeenCalled());
    expect(create.mock.calls[0]?.[0]).toEqual({
      name: "Glow Salon",
      previousApp: "Excel",
      slug: "glow-salon",
      vertical: "Salon or spa",
    });
  });

  it("does not create with a link that breaks the subdomain form", async () => {
    const create = vi.spyOn(setupClient, "create");
    const user = userEvent.setup();
    await wrap(<WorkspaceStep slug={undefined} />);
    await user.type(screen.getByLabelText("Business name"), "Glow");
    const link = screen.getByLabelText("Your link");
    await user.clear(link);
    await user.type(link, "-bad-");
    await user.click(screen.getByRole("button", { name: /Create/u }));
    expect(create).not.toHaveBeenCalled();
    expect(screen.getByText(/Small letters, numbers/u)).toBeTruthy();
  });
});

describe("BrandStep contrast gate", () => {
  it("blocks a main colour under 4.5:1 and names the ratio", async () => {
    vi.spyOn(setupClient, "get").mockResolvedValue(WS);
    const save = vi.spyOn(setupClient, "saveBrand");
    const user = userEvent.setup();
    await wrap(<BrandStep slug="test-biz" />);
    await user.type(await screen.findByLabelText("Main colour"), "#ffeb3b");
    await user.type(screen.getByLabelText("Highlight colour"), "#0f766e");
    expect(screen.getByRole("alert").textContent).toMatch(/4\.5:1/u);
    await user.click(
      screen.getByRole("button", { name: /Save and continue/u })
    );
    expect(save).not.toHaveBeenCalled();
  });

  it("saves a passing pair", async () => {
    vi.spyOn(setupClient, "get").mockResolvedValue(WS);
    const save = vi
      .spyOn(setupClient, "saveBrand")
      .mockResolvedValue({ accent: "#0f766e", primary: "#9f1239" });
    const user = userEvent.setup();
    await wrap(<BrandStep slug="test-biz" />);
    await user.type(await screen.findByLabelText("Main colour"), "#9f1239");
    await user.type(screen.getByLabelText("Highlight colour"), "#0f766e");
    await user.click(
      screen.getByRole("button", { name: /Save and continue/u })
    );
    await waitFor(() => expect(save).toHaveBeenCalled());
  });
});

describe("DetailsStep opening hours", () => {
  it("starts closed on every day and allows two ranges a day, no more", async () => {
    vi.spyOn(setupClient, "get").mockResolvedValue(WS);
    const user = userEvent.setup();
    await wrap(<DetailsStep slug="test-biz" />);
    await screen.findByText("Opening hours");
    expect(screen.getAllByText("Closed")).toHaveLength(7);
    const add = screen.getByRole("button", { name: "Add a range on Monday" });
    await user.click(add);
    await user.click(
      screen.getByRole("button", { name: "Add a range on Monday" })
    );
    expect(
      screen.queryByRole("button", { name: "Add a range on Monday" })
    ).toBeNull();
    expect(screen.getByLabelText("Monday range 2 from")).toBeTruthy();
  });

  it("refuses a bad GSTIN before saving", async () => {
    vi.spyOn(setupClient, "get").mockResolvedValue(WS);
    const save = vi.spyOn(setupClient, "saveDetails");
    const user = userEvent.setup();
    await wrap(<DetailsStep slug="test-biz" />);
    await user.type(await screen.findByLabelText("GST number"), "BAD");
    await user.click(
      screen.getByRole("button", { name: /Save and continue/u })
    );
    expect(screen.getByRole("alert").textContent).toMatch(/GSTIN/u);
    expect(save).not.toHaveBeenCalled();
  });

  it("refuses the same prefix for PI and INV", async () => {
    vi.spyOn(setupClient, "get").mockResolvedValue(WS);
    const save = vi.spyOn(setupClient, "saveDetails");
    const user = userEvent.setup();
    await wrap(<DetailsStep slug="test-biz" />);
    const inv = await screen.findByLabelText("Tax invoice prefix");
    await user.clear(inv);
    await user.type(inv, "PI");
    await user.click(
      screen.getByRole("button", { name: /Save and continue/u })
    );
    expect(screen.getByRole("alert").textContent).toMatch(/must differ/u);
    expect(save).not.toHaveBeenCalled();
  });
});
