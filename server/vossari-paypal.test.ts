import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { captureBookOrder, createBookOrder } from "./vossari-paypal";

vi.mock("./_core/env", () => ({
  ENV: {
    paypalClientId: "test",
    paypalClientSecret: "test",
    paypalEnvironment: "sandbox",
    paypalApiBaseUrl: "https://api-m.sandbox.paypal.com",
  },
}));
vi.mock("./garden-paypal", () => ({ accessToken: async () => "fake-token" }));

const order = { orderId: "ORDER1", price: "34.90", reference: "book-123" };
const input = { ...order, title: "Cosmichronica", origin: "https://example.test" };
const amount = { currency_code: "EUR", value: order.price };
const capture = { id: "CAPTURE1", status: "COMPLETED", amount };
const unit = { amount, custom_id: order.reference };
const approved = { id: order.orderId, intent: "CAPTURE", status: "APPROVED", purchase_units: [unit] };
const paid = {
  ...approved,
  status: "COMPLETED",
  purchase_units: [{ ...unit, payments: { captures: [capture] } }],
};
const approve = "https://www.sandbox.paypal.com/checkoutnow?token=ORDER1";
const created = (href: string) => Response.json({
  id: order.orderId,
  links: [{ rel: "payer-action", href }],
});
const stub = vi.fn<typeof fetch>();
beforeEach(() => {
  stub.mockReset();
  vi.stubGlobal("fetch", stub);
});
afterEach(() => { vi.unstubAllGlobals(); });

describe("Vossari PayPal orders", () => {
  it("uses the invoice, fixed callback paths and stable create key", async () => {
    stub.mockImplementation(async () => created(approve));
    expect(await createBookOrder(input)).toEqual({ orderId: order.orderId, approveUrl: approve });
    await createBookOrder(input);
    const [first, second] = stub.mock.calls.map(([, options]) => options!);
    expect(new Headers(first.headers).get("paypal-request-id")).toBeTruthy();
    expect(second.headers).toEqual(first.headers);
    const body = JSON.parse(String(first.body));
    expect(body.purchase_units).toEqual([{ ...unit, description: input.title }]);
    expect(body.payment_source.paypal.experience_context).toMatchObject({
      return_url: input.origin + "/vossari-archive?checkout=return",
      cancel_url: input.origin + "/vossari-archive?checkout=cancel",
    });
  });
  it.each([approve.replace(".com", ".com.example.org"), approve + "&token=OTHER",
    approve.replace("ORDER1", "OTHER"), approve.replace("https:", "http:")])(
    "rejects a mismatched approval URL %s", async href => {
      stub.mockResolvedValueOnce(created(href));
      await expect(createBookOrder(input)).rejects.toThrow();
    });
  it("rejects malformed amounts and IDs before sending requests", async () => {
    await expect(createBookOrder({ ...input, price: "34.909" })).rejects.toThrow();
    await expect(captureBookOrder({ ...order, orderId: "../other" })).rejects.toThrow();
    expect(stub).not.toHaveBeenCalled();
  });
  it("captures only an approved order and accepts its confirmed settlement", async () => {
    stub.mockResolvedValueOnce(Response.json(approved))
      .mockResolvedValueOnce(Response.json({ id: order.orderId }, { status: 201 }))
      .mockResolvedValueOnce(Response.json(paid));
    await expect(captureBookOrder(order)).resolves.toEqual({ captureId: capture.id });
    expect(stub.mock.calls[1][0]).toBe("https://api-m.sandbox.paypal.com/v2/checkout/orders/ORDER1/capture");
  });
  it("recovers a lost capture response and never charges again on replay", async () => {
    stub.mockResolvedValueOnce(Response.json(approved))
      .mockRejectedValueOnce(new Error("lost response"))
      .mockResolvedValueOnce(Response.json(paid))
      .mockResolvedValueOnce(Response.json(paid));
    for (let attempt = 0; attempt < 2; attempt++)
      expect(await captureBookOrder(order)).toEqual({ captureId: capture.id });
    expect(stub.mock.calls.map(([, opts]) => opts!.method)).toEqual(["GET", "POST", "GET", "GET"]);
    expect(new Headers(stub.mock.calls[1][1]!.headers).get("paypal-request-id")).toBeTruthy();
  });
  it.each([
    { ...approved, id: "OTHER" },
    { ...approved, purchase_units: [unit, unit] },
    { ...approved, purchase_units: [{ ...unit, custom_id: "another" }] },
    { ...approved, purchase_units: [{ ...unit, amount: { ...amount, currency_code: "USD" } }] },
    { ...approved, status: "CREATED" },
    { ...paid, purchase_units: [{ ...unit, payments: { captures: [capture, capture] } }] },
    { ...paid, purchase_units: [{ ...unit, payments: { captures: [capture], refunds: [{}] } }] },
  ])("rejects mismatched or unapproved order %# without a capture", async data => {
    stub.mockResolvedValueOnce(Response.json(data));
    await expect(captureBookOrder(order)).rejects.toThrow();
    expect(stub).toHaveBeenCalledTimes(1);
  });
  it.each([{ status: "PENDING" }, { status: "REFUNDED" }, { custom_id: "other" },
    { amount: { ...amount, value: "1.00" } }, { amount: { ...amount, currency_code: "USD" } }])(
    "withholds delivery for an unverified capture %#", async fields => {
      stub.mockResolvedValueOnce(Response.json(approved))
        .mockResolvedValueOnce(Response.json({ status: "COMPLETED" }))
        .mockResolvedValueOnce(Response.json({
          ...paid, purchase_units: [{ ...unit, payments: { captures: [{ ...capture, ...fields }] } }],
        }));
      await expect(captureBookOrder(order)).rejects.toThrow();
    });
});
