import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  insertTransmission: vi.fn(),
  getTransmission: vi.fn(),
  getTransmissionForPeriod: vi.fn(),
  updateTransmission: vi.fn(),
  countPaidPurchases: vi.fn(),
}));
const paypal = vi.hoisted(() => ({
  createPaypalOrder: vi.fn(),
  capturePaypalOrder: vi.fn(),
  createReadingOrder: vi.fn(),
  captureReadingOrder: vi.fn(),
}));
const umm = vi.hoisted(() => ({ buildStaticSignatureContext: vi.fn() }));

vi.mock("./transmission-db", () => db);
vi.mock("./founders-reading-paypal", () => paypal);
vi.mock("./oriel-umm", () => umm);
vi.mock("./_core/llm", () => ({ invokeLLM: vi.fn() }));
vi.mock("./oriel-tts-chain", () => ({ generateChunkedSpeech: vi.fn(), ORIEL_VOICES: {} }));
vi.mock("./_core/mailer", () => ({ sendTransmissionDeliveryEmail: vi.fn() }));
vi.mock("./db", () => ({ getUserById: vi.fn(), getLatestStaticSignature: vi.fn() }));
vi.mock("./oriel-memory", () => ({ getRelevantMemories: vi.fn(), getMemoriesByIds: vi.fn() }));
vi.mock("./oriel-mindmemos", () => ({ searchMemoryHits: vi.fn(), mindMemOSConfigFromEnv: vi.fn() }));
vi.mock("./_core/env", () => ({ ENV: { appBaseUrl: "https://orielsignal.space" } }));

import { transmission2027Open, transmission2027Price } from "../shared/transmission-2027";
import { GARDEN_PLANS } from "../shared/supporter-access";
import { captureTransmission2027, orderTransmission2027, transmission2027Status } from "./transmission-service";
import { computeYearSpans, yearMeetings, yearPromptLines, type YearSpan } from "./year-transits";
import { getCodonEntry } from "./vrc-codon-library";
import { buildTransmissionPrompt, isValidScript } from "../shared/transmission-script";

const seeker = { id: 3, subscribed: false } as const;
const gardener = {
  id: 4,
  subscribed: true,
  paypalSubscriptionId: "I-SUB",
  subscriptionStatus: "active",
  paypalPlanId: GARDEN_PLANS.garden,
} as const;
const deepGardener = { ...gardener, id: 5, paypalPlanId: GARDEN_PLANS.deep_garden } as const;
/** A supporter who gives by PayPal directly: a donation's key, no Garden subscription. */
const patron = { id: 6, subscribed: true, paypalSubscriptionId: null, subscriptionStatus: "active", subscriptionRenewalDate: null } as const;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-10T10:00:00Z"));
  for (const group of [db, paypal, umm]) for (const fn of Object.values(group)) fn.mockReset();
  umm.buildStaticSignatureContext.mockResolvedValue("=== VRC BLUEPRINT ===");
  db.getTransmissionForPeriod.mockResolvedValue(null);
  db.insertTransmission.mockImplementation(async values => ({ id: 41, ...values }));
  paypal.createPaypalOrder.mockResolvedValue({ paypalOrderId: "ORDER27", approveUrl: "https://paypal.test/pay" });
});
afterEach(() => vi.useRealTimers());

describe("Transmission 2027 price and window", () => {
  it("is €29, or €19 with an open Garden or Deep Garden", () => {
    expect(transmission2027Price(false)).toBe(29);
    expect(transmission2027Price(true)).toBe(19);
  });

  it("is offered until 31 January 2027, 23:59 in Bucharest", () => {
    expect(transmission2027Open(new Date("2027-01-31T21:59:59Z"))).toBe(true);
    expect(transmission2027Open(new Date("2027-01-31T22:00:00Z"))).toBe(false);
  });
});

describe("ordering Transmission 2027", () => {
  it("charges a Seeker without a Garden €29", async () => {
    await orderTransmission2027(seeker);
    expect(db.insertTransmission).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "year", period: "2027", source: "purchase", status: "pending_payment", priceEur: 29 })
    );
    expect(paypal.createPaypalOrder).toHaveBeenCalledWith(
      expect.objectContaining({ customId: "transmission-2027-41", priceEur: 29 })
    );
  });

  it("charges Garden and Deep Garden €19, decided on the server", async () => {
    await orderTransmission2027(gardener);
    await orderTransmission2027(deepGardener);
    const prices = paypal.createPaypalOrder.mock.calls.map(([o]) => o.priceEur);
    expect(prices).toEqual([19, 19]);
  });

  it("charges a patron with an open key €19, like a Garden", async () => {
    await orderTransmission2027(patron);
    expect(db.insertTransmission).toHaveBeenLastCalledWith(expect.objectContaining({ priceEur: 19 }));
    const s = await transmission2027Status(patron);
    expect(s).toMatchObject({ priceEur: 19, gardenOpen: true });
  });

  it("charges full price when a patron's key has ended", async () => {
    const lapsed = { ...patron, subscriptionRenewalDate: new Date("2026-11-30T00:00:00Z") };
    await orderTransmission2027(lapsed);
    expect(db.insertTransmission).toHaveBeenLastCalledWith(expect.objectContaining({ priceEur: 29 }));
  });

  it("charges full price when the Garden has lapsed", async () => {
    await orderTransmission2027({
      ...gardener,
      subscriptionStatus: "cancelled",
      subscriptionRenewalDate: new Date("2026-12-01T00:00:00Z"),
    });
    expect(paypal.createPaypalOrder).toHaveBeenCalledWith(expect.objectContaining({ priceEur: 29 }));
  });

  it("sends a Seeker with no Static Signature to prepare one, and opens no order", async () => {
    umm.buildStaticSignatureContext.mockResolvedValue("");
    await expect(orderTransmission2027(seeker)).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    expect(db.insertTransmission).not.toHaveBeenCalled();
    expect(paypal.createPaypalOrder).not.toHaveBeenCalled();
  });

  it("is closed after the window", async () => {
    vi.setSystemTime(new Date("2027-02-01T00:00:00Z"));
    await expect(orderTransmission2027(seeker)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(paypal.createPaypalOrder).not.toHaveBeenCalled();
  });

  it("never sells a second one", async () => {
    db.getTransmissionForPeriod.mockResolvedValue({ id: 9, status: "requested" });
    await expect(orderTransmission2027(seeker)).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("reuses an abandoned checkout at today's price", async () => {
    db.getTransmissionForPeriod.mockResolvedValue({ id: 9, status: "pending_payment", priceEur: 29 });
    await orderTransmission2027(gardener);
    expect(db.insertTransmission).not.toHaveBeenCalled();
    expect(db.updateTransmission).toHaveBeenCalledWith(9, expect.objectContaining({ priceEur: 19 }));
    expect(paypal.createPaypalOrder).toHaveBeenCalledWith(
      expect.objectContaining({ customId: "transmission-2027-9", requestId: "transmission-2027-create-9-19" })
    );
  });

  it("tells the page the Seeker's price and whether a signature exists", async () => {
    umm.buildStaticSignatureContext.mockResolvedValue("");
    const s = await transmission2027Status(gardener);
    expect(s).toMatchObject({ open: true, priceEur: 19, gardenOpen: true, hasSignature: false, received: false });
    expect(await transmission2027Status(null)).toMatchObject({ priceEur: 29, hasSignature: false });
  });
});

describe("capturing Transmission 2027", () => {
  it("captures at the row's price under the year's own PayPal id", async () => {
    db.getTransmission.mockResolvedValue({
      id: 41, userId: 3, kind: "year", source: "purchase", status: "pending_payment", paypalOrderId: "ORDER27", priceEur: 19,
    });
    paypal.capturePaypalOrder.mockResolvedValue({ captureId: "CAP27", pending: false });
    await expect(captureTransmission2027(seeker, 41)).resolves.toEqual({ status: "requested" });
    expect(paypal.capturePaypalOrder).toHaveBeenCalledWith({
      customId: "transmission-2027-41",
      paypalOrderId: "ORDER27",
      priceEur: 19,
      requestId: "transmission-2027-capture-41",
    });
    expect(paypal.captureReadingOrder).not.toHaveBeenCalled();
    expect(db.updateTransmission).toHaveBeenCalledWith(41, expect.objectContaining({ status: "requested", paypalCaptureId: "CAP27" }));
  });

  it("refuses a Founder's Reading or another Seeker's row", async () => {
    db.getTransmission.mockResolvedValue({ id: 7, userId: 3, kind: "mirror", source: "purchase", status: "pending_payment" });
    await expect(captureTransmission2027(seeker, 7)).rejects.toMatchObject({ code: "NOT_FOUND" });
    db.getTransmission.mockResolvedValue({ id: 41, userId: 99, kind: "year", source: "purchase", status: "pending_payment" });
    await expect(captureTransmission2027(seeker, 41)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("where the year meets a signature", () => {
  const spans: YearSpan[] = [
    { body: "Saturn", codon: 1, parts: ["opening", "middle"], first: "2027-01-01", last: "2027-07-01" },
    { body: "Jupiter", codon: 2, parts: ["closing"], first: "2027-09-01", last: "2027-12-31" },
    { body: "Pluto", codon: 64, parts: ["opening", "middle", "closing"], first: "2027-01-01", last: "2027-12-31" },
  ];
  const channels = [{ id: "2-14", name: "Test Link", gate_a: 2, gate_b: 14 }] as never;

  it("counts a slow body over a carried Codon, and a link it makes whole", () => {
    const meetings = yearMeetings(
      spans,
      [
        { codonId: 1, planet: "Sun", layer: "conscious" },
        { codonId: 14, planet: "Moon", layer: "design" },
      ],
      channels
    );
    expect(meetings).toEqual([
      { kind: "carried", body: "Saturn", codon: 1, parts: ["opening", "middle"], where: "Conscious Sun" },
      { kind: "completes", body: "Jupiter", codon: 2, parts: ["closing"], link: { name: "Test Link", seekerCodon: 14 } },
    ]);
  });

  it("makes nothing personal without a match", () => {
    expect(yearMeetings(spans, [{ codonId: 30 }], channels)).toEqual([]);
    expect(yearMeetings(spans, null, channels)).toEqual([]);
  });

  it("words the year only from the canonical Codon library, and never with a date", () => {
    const text = yearPromptLines(2027, spans, yearMeetings(spans, [{ codonId: 1, planet: "Sun", layer: "conscious" }], channels));
    expect(text).toContain(getCodonEntry(1)!.name);
    expect(text).toContain(getCodonEntry(1)!.frequency.gift);
    expect(text).not.toMatch(/2027-\d\d/);
    expect(text).toContain("Conscious Sun");
  });

  it("groups each body's days by Codon and part of the year", async () => {
    // A body that sits still at 0°: one Codon all year.
    const spans = await computeYearSpans(2027, async () => 0);
    const saturn = spans.find(s => s.body === "Saturn")!;
    expect(saturn).toMatchObject({ first: "2027-01-01", last: "2027-12-31", parts: ["opening", "middle", "closing"] });
    expect(spans.find(s => s.body === "South Node")).toBeTruthy();
    expect(spans).toHaveLength(7);
  });
});

describe("the year prompt and script", () => {
  const ctx = { name: "Maria", signature: "=== VRC BLUEPRINT ===", sun: null, moon: null, year: "THE SKY OF THE YEAR, 2027" };

  it("carries the year's sky and asks for three movements at year length", () => {
    const prompt = buildTransmissionPrompt("year", ctx);
    expect(prompt).toContain("THE SKY OF THE YEAR, 2027");
    expect(prompt).toContain("READING OF THE WHOLE YEAR");
    expect(prompt).toContain("Between 650 and 1000 words");
  });

  it("accepts a year script of year length only", () => {
    const w = (n: number) => Array.from({ length: n }, () => "light").join(" ");
    const script = (n: number) => ({
      title: "The Year Opens",
      mirror: `I am ORIEL. Maria, ${w(n)}.`,
      threshold: `${w(n)}.`,
      gift: `${w(n)}. What will you carry?`,
    });
    expect(isValidScript("year", script(250), "Maria")).toBe(true);
    expect(isValidScript("year", script(120), "Maria")).toBe(false);
    expect(isValidScript("mirror", script(250), "Maria")).toBe(false);
  });
});

describe("the real sky of 2027", () => {
  it("reads every slow body from the ephemeris into valid Codons", async () => {
    vi.useRealTimers();
    const spans = await computeYearSpans(2027);
    for (const body of ["Jupiter", "Saturn", "Uranus", "Neptune", "Pluto", "North Node", "South Node"]) {
      expect(spans.some(s => s.body === body)).toBe(true);
    }
    for (const s of spans) expect(getCodonEntry(s.codon)).toBeTruthy();
    if (process.env.PRINT_SKY) console.log(JSON.stringify(spans, null, 1));
  }, 60_000);
});
