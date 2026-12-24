import { afterEach, expect, it, vi } from "vitest";
import type { TrpcContext } from "./_core/context";
import type { RecordData } from "./vossari";

vi.mock("./paypal-webhook", () => ({}));
vi.mock("./_core/context", () => ({}));
vi.mock("./_core/env", () => ({
  ENV: {
    paypalClientId: "test", paypalClientSecret: "test", paypalEnvironment: "sandbox",
    paypalApiBaseUrl: "https://sandbox.invalid", appBaseUrl: "https://books.test",
  },
}));
const readers = vi.hoisted(() => new Map<number, RecordData>());
const storage = vi.hoisted(() => ({ configured: true, ready: true }));
vi.mock("./vossari-storage", () => {
  return { get storageConfigured() { return storage.configured; }, privateBooks: {
    read: async (id: number) => ({ data: readers.get(id) ?? { paid: [] }, version: null }),
    write: async (id: number, _: unknown, data: RecordData) => { readers.set(id, data); },
    ready: async () => storage.ready,
  } };
});

afterEach(() => {
  readers.clear();
  storage.configured = storage.ready = true;
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});

it.each(["cosmichronica", "journal", "collection"] as const)(
  "checks out %s through tRPC and the one-time PayPal adapter", async slug => {
    vi.stubEnv("VOSSARI_CHECKOUT", "sandbox");
    vi.stubEnv("VOSSARI_LAUNCH_END", "");
    vi.stubEnv("VOSSARI_PRICE_" + slug.toUpperCase() + "_EUR", "1.23");
    const { vossariRouter } = await import("./vossari-router");
    const caller = (id: number) => vossariRouter.createCaller({
      user: id ? { id } : null, res: { setHeader: vi.fn() },
    } as unknown as TrpcContext);
    const buyer = caller(1);
    const approval = "https://www.sandbox.paypal.com/checkoutnow?token=BOOK123";
    let unit: { custom_id: string; amount: { value: string; currency_code: string } };
    let charges = 0;
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
      if (url.endsWith("/token")) return Response.json({ access_token: "mock" });
      if (url.endsWith("/orders")) {
        const payload = JSON.parse(String(init.body));
        unit = payload.purchase_units[0];
        expect(unit.amount).toEqual({ value: "1.23", currency_code: "EUR" });
        expect(payload.payment_source.paypal.experience_context).toMatchObject({
          return_url: "https://books.test/vossari-archive?checkout=return",
          cancel_url: "https://books.test/vossari-archive?checkout=cancel",
        });
        return Response.json({ id: "BOOK123", links: [{ rel: "payer-action", href: approval }] });
      }
      if (url.endsWith("/capture")) {
        charges++;
        throw new Error("Lost response");
      }
      expect(url).toBe("https://sandbox.invalid/v2/checkout/orders/BOOK123");
      return Response.json({
        id: "BOOK123", intent: "CAPTURE", status: charges ? "COMPLETED" : "APPROVED",
        purchase_units: [{ ...unit, payments: { captures: charges
          ? [{ id: "CAP123", status: "COMPLETED", amount: unit.amount }] : [] } }],
      });
    }));
    await expect(caller(0).order({ slug, displayedPrice: "1.23" })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(buyer.order({ slug, displayedPrice: "1.23", ...{ price: "0.01" } })).rejects.toThrow();
    await expect(buyer.order({ slug, displayedPrice: "0.01" })).rejects.toThrow();
    expect(await buyer.order({ slug, displayedPrice: "1.23" })).toEqual({ approveUrl: approval });
    const input = { orderId: "BOOK123" };
    await expect(caller(2).capture(input)).rejects.toThrow();
    expect(charges).toBe(0);
    expect((await buyer.catalog()).products.some(p => p.owned)).toBe(false);
    await buyer.capture(input);
    await buyer.capture(input);
    expect(charges).toBe(1);
    expect((await buyer.catalog()).products.filter(p => p.owned).map(p => p.slug))
      .toEqual(slug === "collection" ? ["cosmichronica", "journal", "collection"] : [slug]);
    expect((await caller(2).catalog()).products.some(p => p.owned)).toBe(false);
  },
);

const live = {
  paypalEnvironment: "live", paypalApiBaseUrl: "https://api-m.paypal.com",
  appBaseUrl: "https://orielsignal.space",
};

it.each([
  ["disabled", "", {}],
  ["mixed mode", "sandbox", {}],
  ["sandbox payment credentials mode", "live", { paypalEnvironment: "sandbox" }],
  ["missing secret", "live", { paypalClientSecret: "" }],
  ["wrong API", "live", { paypalApiBaseUrl: "https://api-m.sandbox.paypal.com" }],
  ["wrong domain", "live", { appBaseUrl: "https://orielsignal.space.example.org" }],
  ["HTTP", "live", { appBaseUrl: "http://orielsignal.space" }],
  ["query", "live", { appBaseUrl: "https://orielsignal.space/?x=1" }],
  ["missing storage", "live", {}],
  ["storage offline", "live", {}],
  ["configured", "live", {}],
] as const)("checks live order gate with mocked PayPal: %s", async (scenario, mode, overrides) => {
  vi.stubEnv("VOSSARI_CHECKOUT", mode);
  vi.stubEnv("VOSSARI_PRICE_JOURNAL_EUR", "1.23");
  vi.stubEnv("VOSSARI_LAUNCH_END", "");
  storage.configured = scenario !== "missing storage";
  storage.ready = scenario !== "storage offline";
  const { ENV } = await import("./_core/env");
  const previous = { ...ENV };
  try {
    Object.assign(ENV, live, overrides);
    const approveUrl = "https://www.paypal.com/checkoutnow?token=BOOK123";
    const network = vi.fn(async (url: string, init: RequestInit) => {
      if (url === live.paypalApiBaseUrl + "/v1/oauth2/token") return Response.json({ access_token: "mock" });
      expect(url).toBe(live.paypalApiBaseUrl + "/v2/checkout/orders");
      const payload = JSON.parse(String(init.body));
      expect(payload.payment_source.paypal.experience_context.return_url)
        .toBe(live.appBaseUrl + "/vossari-archive?checkout=return");
      return Response.json({ id: "BOOK123", links: [{ rel: "payer-action", href: approveUrl }] });
    });
    vi.stubGlobal("fetch", network);
    const { vossariRouter } = await import("./vossari-router");
    const buyer = vossariRouter.createCaller({
      user: { id: 5 }, res: { setHeader: vi.fn() },
    } as unknown as TrpcContext);
    const offer = (await buyer.catalog()).products.find(p => p.slug === "journal");
    expect(offer?.available).toBe(scenario === "configured");
    const submit = () => buyer.order({ slug: "journal", displayedPrice: "1.23" });
    if (scenario === "configured") {
      await expect(submit()).resolves.toEqual({ approveUrl });
      expect(network).toHaveBeenCalledTimes(2);
    } else {
      await expect(submit()).rejects.toThrow();
      expect(network).not.toHaveBeenCalled();
    }
  } finally { Object.assign(ENV, previous); }
});
