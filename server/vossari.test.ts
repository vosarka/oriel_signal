import { readFileSync } from "node:fs";
import { parse } from "dotenv";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GARDEN_ANNUAL_PLAN } from "../shared/supporter-access";
import { library, type RecordData, type LibraryStore } from "./vossari";
import { captureBookOrder, createBookOrder } from "./vossari-paypal";

vi.mock("./vossari-paypal", () => ({
  createBookOrder: vi.fn(), captureBookOrder: vi.fn(),
}));

const reader = { id: 8, subscribed: false, paypalSubscriptionId: null, subscriptionRenewalDate: null };
const other = { ...reader, id: 9 };
function fixture() {
  let version = 0;
  let data: RecordData = { paid: [] };
  const store: LibraryStore = {
    read: async id => id === 8 ? { data, version: String(version) } : { data: { paid: [] }, version: null },
    write: vi.fn(async (_id, expected, updated) => {
      if (expected !== String(version)) throw new Error("Conflict");
      data = updated;
      version++;
    }),
    ready: vi.fn(async () => true),
    link: vi.fn(async book => "signed/" + book),
  };
  return { store, ...library(store, "https://example.test") };
}
beforeEach(() => {
  vi.resetAllMocks();
  vi.unstubAllEnvs();
  vi.stubEnv("VOSSARI_LAUNCH_END", "");
  vi.stubEnv("VOSSARI_PRICE_COLLECTION_EUR", "44.90");
  vi.stubEnv("VOSSARI_PRICE_JOURNAL_EUR", "1.25");
  vi.stubEnv("VOSSARI_PRICE_COSMICHRONICA_EUR", "2.50");
  vi.stubEnv("VOSSARI_PLANS_JOURNAL", "");
  vi.stubEnv("VOSSARI_PLANS_COSMICHRONICA", "");
  vi.mocked(createBookOrder).mockResolvedValue({ orderId: "ABC", approveUrl: "https://www.paypal.com" });
  vi.mocked(captureBookOrder).mockImplementation(async (_, lock) => {
    await lock?.();
    return { captureId: "CAP" };
  });
});

describe("Vossari library", () => {
  it("quotes server prices and delivers both editions exactly once to their owner", async () => {
    const a = fixture();
    await a.start(reader, "collection");
    expect(createBookOrder).toHaveBeenCalledWith(expect.objectContaining({ price: "44.90" }));
    expect(await a.download(reader, "journal")).toBeNull();
    await expect(a.capture(other, "ABC")).rejects.toThrow();
    expect(captureBookOrder).not.toHaveBeenCalled();
    await a.capture(reader, "ABC");
    await a.capture(reader, "ABC");
    expect(captureBookOrder).toHaveBeenCalledTimes(1);
    expect(await a.download(reader, "journal")).toBe("signed/journal");
    expect(await a.download(reader, "cosmichronica")).toBe("signed/cosmichronica");
    expect(await a.download(other, "journal")).toBeNull();
    await expect(a.start(reader, "journal")).rejects.toThrow();
  });
  it("reserves uncertain payments for recovery and blocks another checkout", async () => {
    const a = fixture();
    await a.start(reader, "journal");
    vi.mocked(captureBookOrder).mockImplementationOnce(async (_, lock) => {
      await lock?.();
      throw new Error("Timeout");
    });
    await expect(a.capture(reader, "ABC")).rejects.toThrow();
    expect((await a.catalog(reader)).resumeOrderId).toBe("ABC");
    await expect(a.start(reader, "collection")).rejects.toThrow();
    expect(await a.download(reader, "journal")).toBeNull();
    await a.capture(reader, "ABC");
    expect(await a.download(reader, "journal")).toBeTruthy();
    expect(await a.download(reader, "cosmichronica")).toBeNull();
    await expect(a.start(reader, "collection")).rejects.toThrow();
  });
  it("fails closed on missing assets and disabled sales", async () => {
    const a = fixture();
    vi.mocked(a.store.ready).mockResolvedValue(false);
    await expect(a.start(reader, "journal")).rejects.toThrow();
    await expect(library(a.store, null).start(reader, "journal")).rejects.toThrow();
    expect(createBookOrder).not.toHaveBeenCalled();
  });
  it("rejects competing checkouts against a stale version", async () => {
    const a = fixture();
    const results = await Promise.allSettled([a.start(reader, "collection"), a.start(reader, "journal")]);
    expect(results.filter(x => x.status === "fulfilled")).toHaveLength(1);
  });
  it("gates annual Garden and Keeper benefits on a verified plan and open standing", async () => {
    vi.stubEnv("VOSSARI_PLANS_JOURNAL", GARDEN_ANNUAL_PLAN + ", KM, KA");
    vi.stubEnv("VOSSARI_PLANS_COSMICHRONICA", "KA");
    const a = fixture();
    const garden = { ...reader, subscribed: true, paypalSubscriptionId: "S",
      subscriptionStatus: "active", paypalPlanId: GARDEN_ANNUAL_PLAN };
    expect(await a.download(garden, "journal")).toBeTruthy();
    expect(await a.download(garden, "cosmichronica")).toBeNull();
    expect(await a.download({ ...garden, paypalPlanId: "KM" }, "journal")).toBeTruthy();
    expect(await a.download({ ...garden, paypalPlanId: "KA" }, "cosmichronica")).toBeTruthy();
    expect(await a.download({ ...garden, subscriptionStatus: "expired" }, "journal")).toBeNull();
    expect(await a.download({ ...garden, paypalPlanId: "unknown" }, "journal")).toBeNull();
  });
});

it.each(["", "0.00", "-1.00", "01.00", "1e2", "1.999", "1000000.00"])(
  "closes an unpriced or invalid offer (%s)", async value => {
    vi.stubEnv("VOSSARI_PRICE_JOURNAL_EUR", value);
    const a = fixture();
    expect((await a.catalog(null)).products.find(p => p.slug === "journal"))
      .toMatchObject({ price: null, available: false });
    await expect(a.start(reader, "journal")).rejects.toThrow();
    expect(createBookOrder).not.toHaveBeenCalled();
  },
);

it("prevents a changed quote from charging but reconciles an already completed capture", async () => {
  const a = fixture();
  await a.start(reader, "cosmichronica");
  vi.stubEnv("VOSSARI_PRICE_COSMICHRONICA_EUR", "3.00");
  await expect(a.capture(reader, "ABC")).rejects.toThrow("Checkout closed");
  vi.stubEnv("VOSSARI_PRICE_COSMICHRONICA_EUR", "2.50");
  vi.mocked(captureBookOrder).mockImplementationOnce(async (_, reserve) => {
    await reserve?.();
    throw new Error("Lost response");
  });
  await expect(a.capture(reader, "ABC")).rejects.toThrow("Lost response");
  vi.stubEnv("VOSSARI_PRICE_COSMICHRONICA_EUR", "3.00");
  vi.mocked(captureBookOrder).mockResolvedValueOnce({ captureId: "DONE" });
  await library(a.store, null).capture(reader, "ABC");
  expect(await a.download(reader, "cosmichronica")).toBeTruthy();
  expect(await a.download(reader, "journal")).toBeNull();
});

it("switches the approved prices at midnight in Bucharest without changing purchased access", async () => {
  const config = parse(readFileSync(new URL("../docs/vossari-prices.env", import.meta.url)));
  for (const [key, value] of Object.entries(config)) vi.stubEnv(key, value);
  const a = fixture();
  const prices = async () => (await a.catalog(null)).products.map(p => p.price);
  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date("2026-12-31T21:59:59.999Z"));
    expect(await prices()).toEqual(["34.90", "19.90", "44.90"]);
    const member = { ...reader, subscribed: true, paypalSubscriptionId: "S",
      subscriptionStatus: "active", paypalPlanId: GARDEN_ANNUAL_PLAN };
    expect(await a.download(member, "journal")).toBeNull();
    await a.start(reader, "collection", "44.90");
    await a.capture(reader, "ABC");
    vi.setSystemTime(new Date("2026-12-31T22:00:00Z"));
    expect(await prices()).toEqual(["49.90", "24.90", "59.90"]);
    await expect(fixture().start(reader, "collection", "44.90")).rejects.toThrow();
    expect(createBookOrder).toHaveBeenCalledTimes(1);
    for (const book of ["journal", "cosmichronica"] as const) {
      expect(await a.download(reader, book)).toBeTruthy();
      expect(await a.download(reader, book)).toBeTruthy();
    }
  } finally { vi.useRealTimers(); vi.unstubAllEnvs(); }
});

it("closes offers on invalid cutoffs or missing introductory prices", async () => {
  const a = fixture();
  vi.stubEnv("VOSSARI_LAUNCH_END", "invalid");
  expect((await a.catalog(null)).products.every(p => !p.available)).toBe(true);
  vi.stubEnv("VOSSARI_LAUNCH_END", "2099-01-01T00:00:00Z");
  vi.stubEnv("VOSSARI_LAUNCH_JOURNAL_EUR", "");
  await expect(a.start(reader, "journal")).rejects.toThrow();
});
