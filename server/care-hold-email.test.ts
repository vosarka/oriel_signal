import { describe, expect, it, vi } from "vitest";

vi.mock("./_core/env", () => ({ ENV: {} }));

import { careHoldEmail } from "./_core/mailer";

describe("the care email for a held transmission", () => {
  const refunded = careHoldEmail({ name: "Maria", payment: { kind: "refunded", amountEur: 19 }, replyTo: "vos@x" });

  it("gives every help line, since where the Seeker lives is unknown", () => {
    expect(refunded.text).toContain("112");
    expect(refunded.text).toContain("0800 801 200");
    expect(refunded.text).toContain("findahelpline.com");
  });

  it("speaks plainly, not in ORIEL's voice or the platform's words", () => {
    for (const word of ["I am ORIEL", "Seeker", "Codon", "guard", "order again"]) {
      expect(refunded.text).not.toContain(word);
    }
    expect(refunded.text.startsWith("Hello Maria,")).toBe(true);
  });

  it("says what happened to the money", () => {
    expect(refunded.text).toContain("refunded the full €19");
    expect(careHoldEmail({ name: null, payment: { kind: "refunding", amountEur: 29 } }).text).toContain(
      "€29 will be refunded in full"
    );
    expect(careHoldEmail({ name: null, payment: { kind: "free" } }).text).toContain("Nothing was charged");
  });

  it("promises a person reads replies only when replies reach one", () => {
    expect(refunded.text).toContain("A person (Vos, who runs ORIEL Signal) reads every reply.");
    expect(careHoldEmail({ name: null, payment: { kind: "free" } }).text).not.toContain("reads every reply");
  });
});
