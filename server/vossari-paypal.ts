import { createHash } from "node:crypto";
import { ENV } from "./_core/env";
import { createPaypalOrder } from "./founders-reading-paypal";
import { accessToken } from "./garden-paypal";

type Invoice = { reference: string; price: string };
type BookOrder = Invoice & { orderId: string };
type Money = { currency_code: string; value: string };
type Capture = {
  id: string;
  status: string;
  custom_id?: string;
  amount: Money;
};
type Order = {
  id: string;
  status: string;
  intent: string;
  purchase_units: Array<{
    custom_id: string;
    amount: Money;
    payments?: { captures?: Capture[]; refunds?: unknown[] };
  }>;
};

export function paypalReady(): boolean {
  return Boolean(ENV.paypalClientId?.trim() && ENV.paypalClientSecret?.trim());
}

const request: typeof fetch = (url, init) =>
  fetch(url, { ...init, redirect: "error", signal: AbortSignal.timeout(12_000) });

const validId = (id: string) => typeof id === "string" && /^[A-Z0-9]{1,36}$/.test(id);

// Retrying the same local transaction must reuse the same PayPal request IDs.
function requestId(action: string, key: string) {
  return "va-" + createHash("sha256").update(action + ":" + key).digest("hex").slice(0, 32);
}

function checkInvoice({ price, reference }: Invoice) {
  if (!paypalReady() || !reference.trim() || reference.length > 127 ||
      !/^\d{1,6}\.\d{2}$/.test(price) || Number(price) <= 0 ||
      Number(price).toFixed(2) !== price) {
    throw new Error("Book checkout unavailable");
  }
}

/** Origin comes from trusted application configuration, never the incoming Host. */
export async function createBookOrder(input: Invoice & { title: string; origin: string }) {
  checkInvoice(input);
  const base = new URL(input.origin);
  const local = ENV.paypalEnvironment === "sandbox" && base.protocol === "http:" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(base.hostname);
  if (base.username || base.password || (base.protocol !== "https:" && !local)) {
    throw new Error("Invalid checkout origin");
  }
  const callback = base.origin + "/vossari-archive?checkout=";
  const { paypalOrderId: orderId, approveUrl } = await createPaypalOrder({
    customId: input.reference,
    description: input.title,
    priceEur: Number(input.price),
    requestId: requestId("create", input.reference),
    returnUrl: callback + "return",
    cancelUrl: callback + "cancel",
  }, request);
  const approval = new URL(approveUrl);
  const allowed = ENV.paypalEnvironment === "live"
    ? "https://www.paypal.com" : "https://www.sandbox.paypal.com";
  if (!validId(orderId) || approval.origin !== allowed || approval.username || approval.password ||
      approval.pathname !== "/checkoutnow" || approval.searchParams.get("token") !== orderId ||
      approval.searchParams.getAll("token").length !== 1) {
    throw new Error("Unexpected PayPal approval link");
  }
  return { orderId, approveUrl: approval.href };
}

/** The caller first resolves the authenticated owner's order from local storage. */
export async function captureBookOrder(input: BookOrder, beforeCharge?: () => Promise<void>): Promise<{ captureId: string }> {
  checkInvoice(input);
  if (!validId(input.orderId)) throw new Error("Invalid PayPal order ID");
  const url = ENV.paypalApiBaseUrl + "/v2/checkout/orders/" + input.orderId;
  const Authorization = "Bearer " + await accessToken(request);
  const matches = (amount?: Money) =>
    amount?.currency_code === "EUR" && amount.value === input.price;
  const lookup = async () => {
    const response = await request(url, { method: "GET", headers: { Authorization } });
    if (!response.ok) throw new Error("PayPal order unavailable");
    const order: Order = await response.json();
    const [unit] = order.purchase_units ?? [];
    if (order.id !== input.orderId || order.intent !== "CAPTURE" ||
        !Array.isArray(order.purchase_units) || order.purchase_units.length !== 1 ||
        unit?.custom_id !== input.reference || !matches(unit.amount) ||
        unit.payments?.refunds?.length) {
      throw new Error("PayPal order mismatch");
    }
    return { status: order.status, captures: unit.payments?.captures ?? [] };
  };

  let current = await lookup();
  if (current.status === "APPROVED" && current.captures.length === 0) {
    // Capture responses can be minimal, lost, or replayed. Only the subsequent
    // authoritative order lookup grants access, even if the POST timed out.
    await beforeCharge?.();
    await request(url + "/capture", {
      method: "POST",
      headers: {
        Authorization,
        "Content-Type": "application/json",
        "PayPal-Request-Id": requestId("capture", input.orderId),
      },
    }).catch(() => undefined);
    current = await lookup();
  }
  const [capture] = current.captures;
  if (current.status !== "COMPLETED" || !Array.isArray(current.captures) ||
      current.captures.length !== 1 || capture?.status !== "COMPLETED" ||
      !validId(capture.id) || !matches(capture.amount) ||
      (capture.custom_id !== undefined && capture.custom_id !== input.reference)) {
    throw new Error("Book payment not confirmed");
  }
  return { captureId: capture.id };
}
