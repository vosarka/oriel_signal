import { beforeEach, describe, expect, it, vi } from "vitest";

const writes = vi.hoisted(() => [] as Record<string, unknown>[]);
const fakeDb = vi.hoisted(() => ({
  update: vi.fn(() => ({ set: (values: Record<string, unknown>) => ({ where: async () => void writes.push(values) }) })),
}));
vi.mock("./db", () => ({ getDb: vi.fn(async () => fakeDb) }));
// The real yearly plan id is empty until PayPal has the plan; stand one in.
vi.mock("../shared/supporter-access", async importOriginal => ({
  ...(await importOriginal<typeof import("../shared/supporter-access")>()),
  monthsPaidFor: (planId: string | null | undefined) => (planId === "P-YEARLY" ? 12 : 1),
}));

import { handlePayPalWebhook, type PayPalWebhookPayload } from "./paypal-webhook";
import * as access from "../shared/supporter-access";

const monthsAgo = (n: number) => {
  const d = new Date();
  d.setMonth(d.getMonth() - n);
  return d;
};

const event = (event_type: string, plan_id: string, resource: Record<string, unknown> = {}) =>
  ({
    id: "WH-1",
    event_type,
    create_time: new Date().toISOString(),
    resource: { id: "I-BW452GLLEP1G", status: "ACTIVE", custom_id: "user-7", plan_id, ...resource },
  }) as unknown as PayPalWebhookPayload;

beforeEach(() => {
  writes.length = 0;
  vi.clearAllMocks();
});

describe("Garden paid yearly", () => {
  it("renews in twelve months when it opens", async () => {
    const start = new Date("2026-12-08T10:00:00Z");
    await handlePayPalWebhook(event("BILLING.SUBSCRIPTION.ACTIVATED", "P-YEARLY", { start_time: start.toISOString() }));
    const renewal = writes[0].subscriptionRenewalDate as Date;
    expect(renewal.toISOString()).toBe("2027-12-08T10:00:00.000Z");
  });

  it("stays open until the paid year ends when cancelled", async () => {
    const paid = monthsAgo(2);
    await handlePayPalWebhook(
      event("BILLING.SUBSCRIPTION.CANCELLED", "P-YEARLY", {
        status: "CANCELLED",
        billing_info: { last_payment: { time: paid.toISOString() } },
      })
    );
    const until = new Date(paid);
    until.setMonth(until.getMonth() + 12);
    expect(writes).toEqual([{ subscriptionStatus: "cancelled", subscriptionRenewalDate: until }]);
  });

  it("a monthly Garden cancelled two months after its last payment closes", async () => {
    await handlePayPalWebhook(
      event("BILLING.SUBSCRIPTION.CANCELLED", access.GARDEN_PLANS.garden, {
        status: "CANCELLED",
        billing_info: { last_payment: { time: monthsAgo(2).toISOString() } },
      })
    );
    expect(writes).toEqual([{ subscriptionStatus: "cancelled", subscribed: false }]);
  });
});

describe("the plans' billing periods", async () => {
  const real = await vi.importActual<typeof import("../shared/supporter-access")>("../shared/supporter-access");

  it("monthly plans pay for one month", () => {
    expect(real.monthsPaidFor(real.GARDEN_PLANS.garden)).toBe(1);
    expect(real.monthsPaidFor(real.GARDEN_PLANS.deep_garden)).toBe(1);
    expect(real.monthsPaidFor(null)).toBe(1);
    expect(real.monthsPaidFor("")).toBe(1);
  });

  it.runIf(real.GARDEN_ANNUAL_PLAN)("the yearly plan pays for twelve and is one of the Garden's plans", () => {
    expect(real.monthsPaidFor(real.GARDEN_ANNUAL_PLAN)).toBe(12);
    expect(real.gardenSubscriptionPlanIds()).toContain(real.GARDEN_ANNUAL_PLAN);
  });

  it("an unset yearly plan is never accepted as a Garden plan", () => {
    expect(real.gardenSubscriptionPlanIds()).not.toContain("");
  });
});
