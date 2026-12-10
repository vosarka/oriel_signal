import { describe, expect, it } from "vitest";
import { accessTier, dailyMeasure, freeBook, GARDEN_PLANS, isSupporter, patronLevel, supporterKind, TIER_ACCESS } from "../shared/supporter-access";

const now = new Date("2026-10-01T12:00:00Z");
const base = { subscribed: true, paypalSubscriptionId: null, subscriptionRenewalDate: null };

describe("supporterKind", () => {
  it("treats an unmarked account as free", () => {
    expect(supporterKind({ ...base, subscribed: false }, now)).toBeNull();
  });

  it("reads a marked account without a PayPal subscription as an open-ended patron", () => {
    expect(supporterKind(base, now)).toBe("patron");
  });

  it("lets a 30-day key lapse on its own", () => {
    const key = { ...base, subscriptionRenewalDate: "2026-10-15T23:59:59Z" };
    expect(supporterKind(key, now)).toBe("patron");
    expect(supporterKind(key, new Date("2026-10-16T00:00:00Z"))).toBeNull();
  });

  it("leaves a Garden member's standing to PayPal, whatever the renewal date says", () => {
    const garden = {
      ...base,
      paypalSubscriptionId: "I-BW452GLLEP1G",
      subscriptionStatus: "active",
      subscriptionRenewalDate: "2026-09-01T00:00:00Z",
    };
    expect(supporterKind(garden, now)).toBe("garden");
  });

  it("keeps a cancelled Garden open only until the month already paid for ends", () => {
    const cancelled = {
      ...base,
      paypalSubscriptionId: "I-BW452GLLEP1G",
      subscriptionStatus: "cancelled",
      subscriptionRenewalDate: "2026-10-10T00:00:00Z",
    };
    expect(supporterKind(cancelled, now)).toBe("garden");
    expect(supporterKind(cancelled, new Date("2026-10-10T00:00:01Z"))).toBeNull();
    expect(supporterKind({ ...cancelled, subscriptionRenewalDate: null }, now)).toBeNull();
  });

  it("never reads a subscription that is not active as an open-ended Garden", () => {
    // A cancelled member who clicked Subscribe again and left: status "free", fresh id.
    const abandoned = {
      ...base,
      paypalSubscriptionId: "I-NEWCHECKOUT1",
      subscriptionStatus: "free",
      subscriptionRenewalDate: "2026-09-20T00:00:00Z",
    };
    expect(supporterKind(abandoned, now)).toBeNull();
    expect(accessTier(abandoned, now)).toBe("free");
  });
});

describe("patron levels and limits", () => {
  it("follows Vos's bands (2026-10-25): Seed to 30, Keeper to 100, Steward to 250, Pillar to 500, Keystone above", () => {
    expect(patronLevel(0)).toBe("seed");
    expect(patronLevel(30)).toBe("seed");
    expect(patronLevel(30.01)).toBe("keeper");
    expect(patronLevel(100)).toBe("keeper");
    expect(patronLevel(101)).toBe("steward");
    expect(patronLevel(250)).toBe("steward");
    expect(patronLevel(251)).toBe("pillar");
    expect(patronLevel(500)).toBe("pillar");
    expect(patronLevel(500.01)).toBe("keystone");
    expect(patronLevel(6000)).toBe("keystone");
  });

  it("gives a Keystone donor the Garden base, its bonus, and the book", () => {
    const keystone = { ...base, donated: 6000 };
    expect(dailyMeasure(keystone, now).messagesPerDay).toBe(300);
    expect(dailyMeasure(keystone, now).voicePerDay).toBe(300);
    expect(freeBook(keystone)).toBe(true);
  });

  it("limits free visitors to 4 written messages and no spoken replies", () => {
    const free = dailyMeasure({ ...base, subscribed: false }, now);
    expect(free).toMatchObject({ messagesPerDay: 4, voicePerDay: 0 });
  });

  it("drops a lapsed key back to free whatever was donated", () => {
    const lapsed = { ...base, donated: 6000, subscriptionRenewalDate: "2026-09-01T00:00:00Z" };
    expect(accessTier(lapsed, now)).toBe("free");
  });
});

describe("the Garden plans", () => {
  const garden = {
    ...base,
    paypalSubscriptionId: "I-BW452GLLEP1G",
    subscriptionStatus: "active",
    subscriptionRenewalDate: "2026-10-20T00:00:00Z",
  };

  it("tells Deep Garden from Garden by the PayPal plan", () => {
    expect(accessTier({ ...garden, paypalPlanId: GARDEN_PLANS.deep_garden }, now)).toBe("deep_garden");
    expect(accessTier({ ...garden, paypalPlanId: "P-ANY-OTHER" }, now)).toBe("garden");
  });

  it("keeps a cancelled Garden open until the paid month ends", () => {
    const cancelled = { ...garden, subscriptionStatus: "cancelled" };
    expect(accessTier(cancelled, now)).toBe("garden");
    expect(accessTier(cancelled, new Date("2026-10-20T00:00:01Z"))).toBe("free");
  });

  it("lets a patron who joins the Garden keep the larger of the two", () => {
    expect(accessTier({ ...garden, donated: 2000 }, now)).toBe("garden");
    expect(accessTier({ ...garden, donated: 50, paypalPlanId: GARDEN_PLANS.deep_garden }, now)).toBe("deep_garden");
  });
});

describe("supporter features (profile reading, Bio-Architecture)", () => {
  it("open for every tier above free and for admins, closed for free and signed-out", () => {
    expect(isSupporter(null)).toBe(false);
    expect(isSupporter({ ...base, subscribed: false }, now)).toBe(false);
    expect(isSupporter({ ...base, subscribed: false, role: "admin" }, now)).toBe(true);
    expect(isSupporter(base, now)).toBe(true); // a patron, Seed
    expect(isSupporter({ ...base, paypalSubscriptionId: "I-X", subscriptionStatus: "active" }, now)).toBe(true);
  });
});

describe("the Keeper", () => {
  it("counts the old Deep Garden plan as a Keeper, and a Garden as not", async () => {
    const { isKeeperPlan, GARDEN_PLANS, monthsPaidFor, GARDEN_ANNUAL_PLAN } = await import("../shared/supporter-access");
    expect(isKeeperPlan(GARDEN_PLANS.deep_garden)).toBe(true);
    expect(isKeeperPlan(GARDEN_PLANS.garden)).toBe(false);
    expect(isKeeperPlan("")).toBe(false);
    expect(monthsPaidFor(GARDEN_ANNUAL_PLAN)).toBe(12);
    expect(monthsPaidFor(GARDEN_PLANS.deep_garden)).toBe(1);
    const { KEEPER_PLANS } = await import("../shared/supporter-access");
    expect(isKeeperPlan(KEEPER_PLANS.monthly)).toBe(true);
    expect(isKeeperPlan(KEEPER_PLANS.yearly)).toBe(true);
    expect(monthsPaidFor(KEEPER_PLANS.yearly)).toBe(12);
    expect(monthsPaidFor(KEEPER_PLANS.monthly)).toBe(1);
  });
});
