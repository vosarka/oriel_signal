import { beforeEach, describe, expect, it, vi } from "vitest";
import { GARDEN_PLANS } from "../shared/supporter-access";

const tdb = vi.hoisted(() => ({
  listOracleCandidates: vi.fn(),
  getMonthly: vi.fn(),
  insertTransmission: vi.fn(),
}));
const service = vi.hoisted(() => ({ generateScript: vi.fn(), newToken: () => "t".repeat(64) }));
const umm = vi.hoisted(() => ({ buildStaticSignatureContext: vi.fn() }));
vi.mock("./transmission-db", () => tdb);
vi.mock("./transmission-service", () => service);
vi.mock("./oriel-umm", () => umm);

import { oracleMonth, startOracleMonth } from "./oracle-monthly";

const now = new Date("2026-12-10T09:00:00Z");
const member = (id: number, extra: object = {}) => ({
  id,
  subscribed: true,
  paypalSubscriptionId: `I-${id}`,
  paypalPlanId: GARDEN_PLANS.deep_garden,
  subscriptionStatus: "active",
  subscriptionRenewalDate: new Date("2027-01-10T00:00:00Z"),
  ...extra,
});

describe("Oracle's monthly transmission", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    umm.buildStaticSignatureContext.mockResolvedValue("=== VRC BLUEPRINT ===");
    tdb.getMonthly.mockResolvedValue(null);
    tdb.insertTransmission.mockImplementation(async v => ({ id: v.userId * 10, ...v }));
  });

  it("names the month and turns between what it asks and a ritual", () => {
    expect(oracleMonth(now)).toEqual({ period: "2026-12", kind: "ritual" });
    expect(oracleMonth(new Date("2027-01-01T00:00:00Z"))).toEqual({ period: "2027-01", kind: "threshold" });
  });

  it("starts one for each open member, through the same writing path", async () => {
    tdb.listOracleCandidates.mockResolvedValue([member(1)]);
    expect(await startOracleMonth(now)).toEqual([10]);
    expect(tdb.insertTransmission).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 1, kind: "ritual", source: "deep_garden", period: "2026-12", status: "requested" })
    );
    expect(service.generateScript).toHaveBeenCalledWith(10);
  });

  it("never sends a second in the same month", async () => {
    tdb.listOracleCandidates.mockResolvedValue([member(1)]);
    tdb.getMonthly.mockResolvedValue({ id: 3 });
    expect(await startOracleMonth(now)).toEqual([]);
    expect(tdb.insertTransmission).not.toHaveBeenCalled();
  });

  it("skips a lapsed member and one with no signature yet", async () => {
    tdb.listOracleCandidates.mockResolvedValue([
      member(1, { subscriptionStatus: "cancelled", subscriptionRenewalDate: new Date("2026-12-01T00:00:00Z") }),
      member(2),
    ]);
    umm.buildStaticSignatureContext.mockResolvedValue("");
    expect(await startOracleMonth(now)).toEqual([]);
  });

  it("keeps going when one member's row cannot be made", async () => {
    tdb.listOracleCandidates.mockResolvedValue([member(1), member(2)]);
    tdb.insertTransmission.mockRejectedValueOnce(new Error("Duplicate entry"));
    expect(await startOracleMonth(now)).toEqual([20]);
  });
});
