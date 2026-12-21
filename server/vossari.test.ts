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
    vi.stubEnv("VOSSARI_BENEFITS", "true");
    vi.stubEnv("VOSSARI_KEEPER_ANNUAL_PLAN", "KA");
    vi.stubEnv("VOSSARI_KEEPER_MONTHLY_PLAN", "KM");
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
