import { describe, expect, it } from "vitest";

import {
  APPROVE_LINK_HOURS,
  approveNote,
  canRecord,
  cannotApprove,
  hashToken,
  linkState,
  newToken,
  payable,
} from "./payments";

const shared = {
  kind: "reply" as const,
  sharedAt: new Date(),
  payBy: "2026-12-20",
  dueDate: null,
  cancelled: false,
};
const today = "2026-12-16";

describe("payable", () => {
  it("refuses cancelled, unshared, paid and expired invoices", () => {
    expect(payable({ ...shared, cancelled: true }, 100, [], today).ok).toBe(
      false
    );
    expect(payable({ ...shared, sharedAt: null }, 100, [], today).ok).toBe(
      false
    );
    expect(
      payable(shared, 100, [{ amountPaise: 100, status: "approved" }], today)
        .reason
    ).toBe("This invoice is already paid.");
    expect(payable(shared, 100, [], "2026-12-21").reason).toBe(
      "This request is no longer valid: it expired on 2026-12-20."
    );
    expect(payable(shared, 100, [], today).ok).toBe(true);
  });
});

describe("canRecord", () => {
  const ok = { amountPaise: 500, method: "upi" as const, hasProof: true };
  it("needs an amount above 0", () => {
    expect(canRecord({ ...ok, amountPaise: 0 }, 1000, [])).toBe(
      "Enter the amount received."
    );
  });
  it("refuses more than is still open after pending payments (D76)", () => {
    expect(
      canRecord(ok, 1000, [{ amountPaise: 600, status: "pending" }])
    ).toMatch(/more than is still open/u);
    expect(canRecord(ok, 1000, [{ amountPaise: 500, status: "pending" }])).toBe(
      ""
    );
  });
  it("needs proof for UPI and bank, not for cash", () => {
    expect(canRecord({ ...ok, hasProof: false }, 1000, [])).toBe(
      "Attach the UPI screenshot or receipt as proof."
    );
    expect(
      canRecord({ ...ok, method: "bank", hasProof: false }, 1000, [])
    ).toBe("Attach the Bank transfer screenshot or receipt as proof.");
    expect(
      canRecord({ ...ok, method: "cash", hasProof: false }, 1000, [])
    ).toBe("");
  });
});

describe("cannotApprove (D57, D74)", () => {
  const settings = { managerApprovalsEnabled: false, managerLimitPaise: null };
  const owner = { id: "o", role: "owner" as const };
  const manager = { id: "m", role: "manager" as const };
  const pay = { amountPaise: 1000, uploadedById: null };
  it("lets the owner approve", () => {
    expect(cannotApprove(pay, owner, settings, [owner])).toBe("");
  });
  it("lets a manager approve only when on and strictly below the limit", () => {
    expect(cannotApprove(pay, manager, settings, [owner, manager])).toMatch(
      /Managers are off/u
    );
    const on = { managerApprovalsEnabled: true, managerLimitPaise: 1000 };
    expect(cannotApprove(pay, manager, on, [owner, manager])).toMatch(/below/u);
    expect(
      cannotApprove({ ...pay, amountPaise: 999 }, manager, on, [owner, manager])
    ).toBe("");
  });
  it("refuses staff and accountants", () => {
    expect(
      cannotApprove(pay, { id: "s", role: "staff" }, settings, [owner])
    ).toBe("Staff cannot approve payments.");
  });
  it("refuses the uploader when someone else can approve; else self-approve", () => {
    const mine = { amountPaise: 1000, uploadedById: "o" };
    const other = { id: "o2", role: "owner" as const };
    expect(cannotApprove(mine, owner, settings, [owner, other])).toMatch(
      /Someone else/u
    );
    expect(cannotApprove(mine, owner, settings, [owner])).toBe("");
  });
});

describe("approveNote (D76)", () => {
  it("notes a payment made against an older version", () => {
    expect(approveNote(1, 1, 100, [])).toBeNull();
    expect(
      approveNote(1, 2, 12_000, [{ version: 1, totalPaise: 10_000 }])
    ).toBe("Paid against version 1; applied to version 2 (difference ₹20).");
  });
});

describe("approve-from-email link (D57)", () => {
  it("keeps only the hash of a random token", () => {
    const a = newToken();
    expect(a).not.toBe(newToken());
    expect(hashToken(a)).toMatch(/^[0-9a-f]{64}$/u);
    expect(hashToken(a)).not.toContain(a);
  });
  it("is ok, used, or expired after 48 h", () => {
    const up = new Date("2026-12-16T10:00:00Z");
    const exp = new Date(up.getTime() + APPROVE_LINK_HOURS * 3_600_000);
    const p = {
      status: "pending" as const,
      approveTokenUsedAt: null,
      approveTokenExpiresAt: exp,
    };
    expect(linkState(p, new Date("2026-12-18T09:59:00Z"))).toBe("ok");
    expect(linkState(p, new Date("2026-12-18T10:01:00Z"))).toBe("expired");
    expect(linkState({ ...p, status: "approved" }, up)).toBe("used");
    expect(linkState({ ...p, approveTokenUsedAt: up }, up)).toBe("used");
  });
});
