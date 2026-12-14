import { describe, expect, it } from "vitest";
import { availableClaimActions } from "@/lib/claims";

const to = (a: { to: string }[]) => a.map((x) => x.to);

describe("claim workflow (UI mirror of the database rules)", () => {
  it("claimant can submit a draft with items, not an empty one", () => {
    expect(to(availableClaimActions("draft", { role: "employee", isClaimant: true, itemCount: 2 }))).toContain("pending_approval");
    expect(to(availableClaimActions("draft", { role: "employee", isClaimant: true, itemCount: 0 }))).not.toContain("pending_approval");
  });
  it("employees cannot approve", () => {
    expect(to(availableClaimActions("pending_approval", { role: "employee", isClaimant: false, itemCount: 1 }))).not.toContain("approved");
  });
  it("finance admin cannot approve their own claim, owner can", () => {
    expect(to(availableClaimActions("pending_approval", { role: "finance_admin", isClaimant: true, itemCount: 1 }))).not.toContain("approved");
    expect(to(availableClaimActions("pending_approval", { role: "owner", isClaimant: true, itemCount: 1 }))).toContain("approved");
  });
  it("reimbursement requires payment details", () => {
    const a = availableClaimActions("approved", { role: "finance_admin", isClaimant: false, itemCount: 1 }).find((x) => x.to === "reimbursed");
    expect(a?.needsPayment).toBe(true);
  });
  it("rejection and return need a note", () => {
    const acts = availableClaimActions("pending_approval", { role: "owner", isClaimant: false, itemCount: 1 });
    expect(acts.find((x) => x.to === "rejected")?.needsNote).toBe(true);
    expect(acts.find((x) => x.to === "returned_for_amendment")?.needsNote).toBe(true);
  });
  it("accountant can only flag missing documents", () => {
    expect(to(availableClaimActions("sent_to_accountant", { role: "accountant", isClaimant: false, itemCount: 1 }))).toEqual(["missing_documents"]);
  });
  it("closed claims have no actions", () => {
    expect(availableClaimActions("closed", { role: "owner", isClaimant: false, itemCount: 1 })).toEqual([]);
  });
});
