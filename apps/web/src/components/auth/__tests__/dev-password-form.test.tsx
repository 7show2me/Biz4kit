import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { DevPasswordForm } from "../dev-password-form";

describe("DevPasswordForm", () => {
  it("signs in with email and password", async () => {
    const onSubmit = vi.fn();
    const user = userEvent.setup();
    render(<DevPasswordForm onSubmit={onSubmit} />);
    await user.type(screen.getByLabelText("Email"), "owner@example.test");
    await user.type(screen.getByLabelText("Password"), "dev-pass-123");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(onSubmit).toHaveBeenCalledWith({
      email: "owner@example.test",
      mode: "sign-in",
      name: "",
      password: "dev-pass-123",
    });
  });

  it("switches to sign-up and asks for a name", async () => {
    const onSubmit = vi.fn();
    const user = userEvent.setup();
    render(<DevPasswordForm onSubmit={onSubmit} />);
    await user.click(
      screen.getByRole("button", { name: "Create a dev account" })
    );
    await user.type(screen.getByLabelText("Name"), "Test Owner");
    await user.type(screen.getByLabelText("Email"), "owner@example.test");
    await user.type(screen.getByLabelText("Password"), "dev-pass-123");
    await user.click(screen.getByRole("button", { name: "Create account" }));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ mode: "sign-up", name: "Test Owner" })
    );
  });
});
