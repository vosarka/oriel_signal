import { beforeEach, describe, expect, it, vi } from "vitest";
import { GARDEN_PLANS } from "../shared/supporter-access";

const tdb = vi.hoisted(() => ({
  listKeeperCandidates: vi.fn(),
  getMonthly: vi.fn(),
  insertTransmission: vi.fn(),
}));
const service = vi.hoisted(() => ({ generateScript: vi.fn(), newToken: () => "t".repeat(64) }));
const umm = vi.hoisted(() => ({ buildStaticSignatureContext: vi.fn() }));
const db = vi.hoisted(() => ({ getLatestStaticSignature: vi.fn() }));
vi.mock("./transmission-db", () => tdb);
vi.mock("./transmission-service", () => service);
vi.mock("./oriel-umm", () => umm);
vi.mock("./db", () => db);

import { isBirthday, keeperMonth, startKeeperTransmissions } from "./keeper-transmissions";
import { buildTransmissionPrompt } from "../shared/transmission-script";

const now = new Date("2026-12-10T09:00:00Z");
const keeper = (id: number, extra: object = {}) => ({
  id,
  subscribed: true,
  paypalSubscriptionId: `I-${id}`,
  paypalPlanId: GARDEN_PLANS.deep_garden,
  subscriptionStatus: "active",
  subscriptionRenewalDate: new Date("2027-01-10T00:00:00Z"),
  ...extra,
});

describe("what a Keeper receives", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    umm.buildStaticSignatureContext.mockResolvedValue("=== VRC BLUEPRINT ===");
    db.getLatestStaticSignature.mockResolvedValue({ birthDate: "1990-03-04" });
    tdb.getMonthly.mockResolvedValue(null);
    let next = 10;
    tdb.insertTransmission.mockImplementation(async v => ({ id: next++, ...v }));
  });

  it("names the month and turns between what it asks and a ritual", () => {
    expect(keeperMonth(now)).toEqual({ period: "2026-12", kind: "ritual" });
    expect(keeperMonth(new Date("2027-01-01T00:00:00Z"))).toEqual({ period: "2027-01", kind: "threshold" });
  });

  it("knows a birthday, and keeps a 29 February one on the 28th in other years", () => {
    expect(isBirthday("1990-12-10", now)).toBe(true);
    expect(isBirthday("1990-12-11", now)).toBe(false);
    expect(isBirthday("2000-02-29", new Date("2027-02-28T12:00:00Z"))).toBe(true);
    expect(isBirthday("2000-02-29", new Date("2028-02-29T12:00:00Z"))).toBe(true);
    expect(isBirthday(undefined, now)).toBe(false);
  });

  it("starts the month's transmission for each open Keeper, through the same writing path", async () => {
    tdb.listKeeperCandidates.mockResolvedValue([keeper(1)]);
    expect(await startKeeperTransmissions(now)).toEqual([10]);
    expect(tdb.insertTransmission).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 1, kind: "ritual", source: "deep_garden", period: "2026-12", status: "requested" })
    );
    expect(service.generateScript).toHaveBeenCalledWith(10);
  });

  it("adds the birthday ceremony on the day, once", async () => {
    db.getLatestStaticSignature.mockResolvedValue({ birthDate: "1990-12-10" });
    tdb.listKeeperCandidates.mockResolvedValue([keeper(1)]);
    tdb.getMonthly.mockImplementation(async (_id, period) => (period === "2026-12" ? { id: 3 } : null));
    expect(await startKeeperTransmissions(now)).toEqual([10]);
    expect(tdb.insertTransmission).toHaveBeenCalledWith(expect.objectContaining({ kind: "mirror", period: "B2026" }));

    tdb.getMonthly.mockResolvedValue({ id: 4 });
    expect(await startKeeperTransmissions(now)).toEqual([]);
  });

  it("skips a lapsed Keeper and one with no signature yet", async () => {
    tdb.listKeeperCandidates.mockResolvedValue([
      keeper(1, { subscriptionStatus: "cancelled", subscriptionRenewalDate: new Date("2026-12-01T00:00:00Z") }),
      keeper(2),
    ]);
    umm.buildStaticSignatureContext.mockResolvedValue("");
    expect(await startKeeperTransmissions(now)).toEqual([]);
  });

  it("keeps going when one Keeper's row cannot be made", async () => {
    tdb.listKeeperCandidates.mockResolvedValue([keeper(1), keeper(2)]);
    tdb.insertTransmission.mockRejectedValueOnce(new Error("Duplicate entry"));
    expect(await startKeeperTransmissions(now)).toEqual([10]);
  });

  it("tells ORIEL a birthday is a ceremony, and never to say the age", () => {
    const prompt = buildTransmissionPrompt("mirror", { name: "Ana", signature: "x", sun: null, moon: null, birthday: true });
    expect(prompt).toContain("TODAY IS THEIR BIRTHDAY");
    expect(prompt).toContain("Never say their age");
    expect(buildTransmissionPrompt("mirror", { name: "Ana", signature: "x", sun: null, moon: null })).not.toContain("BIRTHDAY");
  });
});
