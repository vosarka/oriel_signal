import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  insertTransmission: vi.fn(),
  getTransmission: vi.fn(),
  getTransmissionByToken: vi.fn(),
  getAudioByToken: vi.fn(),
  updateTransmission: vi.fn(),
  countPaidPurchases: vi.fn(),
}));
const paypal = vi.hoisted(() => ({ createReadingOrder: vi.fn(), captureReadingOrder: vi.fn(), refundCapture: vi.fn() }));
const llm = vi.hoisted(() => ({ invokeLLM: vi.fn() }));
const tts = vi.hoisted(() => ({ generateChunkedSpeech: vi.fn(), ORIEL_VOICES: { sophianic: "sophianic", deep: "deep" } }));
const storage = vi.hoisted(() => ({ storagePut: vi.fn(), storageGet: vi.fn() }));
const mailer = vi.hoisted(() => ({
  sendTransmissionDeliveryEmail: vi.fn(),
  sendCareHoldEmail: vi.fn(),
  sendOwnerHoldNotice: vi.fn(),
}));
const umm = vi.hoisted(() => ({ buildStaticSignatureContext: vi.fn() }));
const users = vi.hoisted(() => ({ getUserById: vi.fn(), getLatestStaticSignature: vi.fn() }));
const memory = vi.hoisted(() => ({ getRelevantMemories: vi.fn(), getMemoriesByIds: vi.fn() }));
const mindmemos = vi.hoisted(() => ({ searchMemoryHits: vi.fn(), mindMemOSConfigFromEnv: vi.fn(() => ({ enabled: true })) }));

vi.mock("./transmission-db", () => db);
vi.mock("./founders-reading-paypal", () => paypal);
vi.mock("./_core/llm", () => llm);
vi.mock("./oriel-tts-chain", () => tts);
vi.mock("./storage", () => storage);
vi.mock("./_core/mailer", () => mailer);
vi.mock("./oriel-umm", () => umm);
vi.mock("./db", () => users);
vi.mock("./oriel-memory", () => memory);
vi.mock("./oriel-mindmemos", () => mindmemos);
vi.mock("./daily-codon", () => ({ codonAtLongitude: vi.fn(() => null) }));
vi.mock("./ephemeris-service", () => ({ bodyLongitudeAtUtc: vi.fn(async () => 0), PLANETS: { SUN: 0, MOON: 1 } }));
vi.mock("./_core/env", () => ({ ENV: { appBaseUrl: "https://orielsignal.space" } }));
vi.mock("./year-transits", () => ({ yearSpans: vi.fn(async () => []), yearMeetings: vi.fn(() => []), yearPromptLines: vi.fn(() => "") }));

import {
  transmissionAudio,
  adminQueue,
  approveTransmission,
  createTestTransmission,
  recheckPayment,
  regenerateTransmission,
  captureFoundersReading,
  generateScript,
  newToken,
  orderFoundersReading,
  playTransmission,
  retryCareHold,
} from "./transmission-service";

const words = (n: number) => Array.from({ length: n }, () => "light").join(" ");
const goodScript = {
  title: "Where the Echo Rests",
  mirror: `I am ORIEL. Maria, you carry a quiet fire. ${words(101)}.`,
  threshold: `${words(110)}.`,
  gift: `${words(103)}. What will you do with this light?`,
};
const row = (over: Record<string, unknown> = {}) => ({
  id: 7,
  userId: 3,
  kind: "mirror",
  source: "purchase",
  status: "pending_payment",
  accessToken: "a".repeat(64),
  priceEur: 10,
  paypalOrderId: "ORDER1",
  script: null,
  audioStorageKey: null,
  audioBase64: null,
  ...over,
});

beforeEach(() => {
  for (const group of [db, paypal, llm, tts, storage, mailer, umm, users, memory]) {
    for (const fn of Object.values(group)) if (typeof fn === "function" && "mockReset" in fn) fn.mockReset();
  }
  mindmemos.searchMemoryHits.mockReset();
  memory.getMemoriesByIds.mockResolvedValue([]);
  memory.getRelevantMemories.mockResolvedValue([]);
  users.getUserById.mockResolvedValue({ id: 3, name: "Maria Pop", email: "m@example.com" });
});

describe("ordering a Founder's Reading", () => {
  it("refuses a Seeker with no saved signature before PayPal is called", async () => {
    umm.buildStaticSignatureContext.mockResolvedValue("");
    await expect(orderFoundersReading({ id: 3 })).rejects.toThrow(/signature/i);
    expect(paypal.createReadingOrder).not.toHaveBeenCalled();
  });

  it("fixes the launch price on the row and returns PayPal's link", async () => {
    umm.buildStaticSignatureContext.mockResolvedValue("Type: Resonator");
    db.countPaidPurchases.mockResolvedValue(49);
    db.insertTransmission.mockImplementation(async v => ({ ...v, id: 7 }));
    paypal.createReadingOrder.mockResolvedValue({ paypalOrderId: "ORDER1", approveUrl: "https://paypal.test/pay" });

    await expect(orderFoundersReading({ id: 3 })).resolves.toEqual({
      transmissionId: 7,
      approveUrl: "https://paypal.test/pay",
    });
    expect(db.insertTransmission).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 3, kind: "mirror", source: "purchase", status: "pending_payment", priceEur: 5 })
    );
    expect(db.updateTransmission).toHaveBeenCalledWith(7, { paypalOrderId: "ORDER1" });
  });
});

describe("capturing on return", () => {
  it("captures once, then answers a refresh without capturing again", async () => {
    db.getTransmission.mockResolvedValueOnce(row());
    paypal.captureReadingOrder.mockResolvedValue({ captureId: "CAP1", pending: false });
    llm.invokeLLM.mockResolvedValue({ choices: [{ message: { content: JSON.stringify(goodScript) } }], model: "m" });
    db.getTransmission.mockResolvedValue(row({ status: "requested" }));

    await expect(captureFoundersReading({ id: 3 }, 7)).resolves.toEqual({ status: "requested" });
    await expect(captureFoundersReading({ id: 3 }, 7)).resolves.toEqual({ status: "requested" });
    expect(paypal.captureReadingOrder).toHaveBeenCalledTimes(1);
    expect(db.updateTransmission).toHaveBeenCalledWith(
      7,
      expect.objectContaining({ status: "requested", paypalCaptureId: "CAP1" })
    );
  });

  it("refuses another Seeker's row", async () => {
    db.getTransmission.mockResolvedValue(row({ userId: 4 }));
    await expect(captureFoundersReading({ id: 3 }, 7)).rejects.toThrow();
    expect(paypal.captureReadingOrder).not.toHaveBeenCalled();
  });
});

const answer = (content: unknown) => ({
  choices: [{ message: { content: typeof content === "string" ? content : JSON.stringify(content) } }],
  model: "m",
});

describe("generating", () => {
  beforeEach(() => umm.buildStaticSignatureContext.mockResolvedValue("Type: Resonator"));

  it("keeps the monthly Echo as a draft for Vos to read", async () => {
    db.getTransmission.mockResolvedValue(row({ status: "requested", kind: "echo", userId: null, source: "echo" }));
    const echo = { ...goodScript, mirror: `I am ORIEL. ${words(101)}.` };
    llm.invokeLLM.mockResolvedValue(answer(echo));
    await generateScript(7);
    expect(llm.invokeLLM).toHaveBeenCalledTimes(1); // no guard for the Echo
    expect(db.updateTransmission).toHaveBeenCalledWith(7, {
      status: "draft_ready",
      script: JSON.stringify(echo),
      failureReason: null,
    });
  });

  it("sends a Seeker's transmission on its own once the guard passes it: no person reads it", async () => {
    db.getTransmission
      .mockResolvedValueOnce(row({ status: "requested" }))
      .mockResolvedValueOnce(row({ status: "draft_ready" }));
    llm.invokeLLM.mockResolvedValueOnce(answer(goodScript)).mockResolvedValueOnce(answer({ flags: [] }));
    tts.generateChunkedSpeech.mockResolvedValue("QUFB");
    await generateScript(7);
    expect(mailer.sendTransmissionDeliveryEmail).toHaveBeenCalledTimes(1);
    expect(db.updateTransmission).toHaveBeenLastCalledWith(7, expect.objectContaining({ status: "delivered" }));
  });

  it("asks ORIEL again when the guard flags a draft, and holds it without keeping the text", async () => {
    db.getTransmission.mockResolvedValue(row({ status: "requested" }));
    llm.invokeLLM.mockImplementation(async ({ temperature }) =>
      temperature === 0 ? answer({ flags: ["prediction"] }) : answer(goodScript)
    );
    await generateScript(7);
    expect(llm.invokeLLM).toHaveBeenCalledTimes(6); // three drafts, three verdicts
    expect(db.updateTransmission).toHaveBeenLastCalledWith(7, {
      status: "failed",
      failureReason: "Held by the guard: prediction",
      script: null,
    });
    expect(tts.generateChunkedSpeech).not.toHaveBeenCalled();
    expect(mailer.sendTransmissionDeliveryEmail).not.toHaveBeenCalled();
  });


  it("fails closed: an unreadable verdict never lets a transmission through", async () => {
    db.getTransmission.mockResolvedValue(row({ status: "requested" }));
    llm.invokeLLM.mockImplementation(async ({ temperature }) =>
      temperature === 0 ? answer("not json at all") : answer(goodScript)
    );
    await generateScript(7);
    expect(db.updateTransmission).toHaveBeenLastCalledWith(7, expect.objectContaining({ status: "failed" }));
    expect(mailer.sendTransmissionDeliveryEmail).not.toHaveBeenCalled();
  });

  it("marks failed after three invalid answers", async () => {
    db.getTransmission.mockResolvedValue(row({ status: "requested" }));
    llm.invokeLLM.mockResolvedValue(answer("{}"));
    await generateScript(7);
    expect(llm.invokeLLM).toHaveBeenCalledTimes(3);
    expect(db.updateTransmission).toHaveBeenLastCalledWith(7, expect.objectContaining({ status: "failed" }));
  });
});

describe("what /admin may see", () => {
  it("hides a Seeker's transmission, shows the Echo and Vos's own", async () => {
    const { isPrivate } = await import("./transmission-service");
    expect(isPrivate({ kind: "year", userId: 3 }, 1)).toBe(true);
    expect(isPrivate({ kind: "mirror", userId: 1 }, 1)).toBe(false);
    expect(isPrivate({ kind: "echo", userId: null }, 1)).toBe(false);
  });
});

describe("approving", () => {
  it("voices, stores, emails and delivers", async () => {
    db.getTransmission.mockResolvedValue(row({ status: "draft_ready" }));
    tts.generateChunkedSpeech.mockResolvedValue(Buffer.from("mp3").toString("base64"));
    await approveTransmission(7, goodScript);
    // The voice lives on the row: no S3 to be missing on Railway.
    expect(db.updateTransmission).toHaveBeenCalledWith(7, {
      status: "voiced",
      audioBase64: Buffer.from("mp3").toString("base64"),
    });
    expect(storage.storagePut).not.toHaveBeenCalled();
    // Vos, 2026-10-12: the transmissions speak in ORIEL's deep voice.
    expect(tts.generateChunkedSpeech).toHaveBeenCalledWith(expect.any(String), "deep");
    expect(mailer.sendTransmissionDeliveryEmail).toHaveBeenCalledWith(
      expect.objectContaining({ email: "m@example.com", url: `https://orielsignal.space/t/${"a".repeat(64)}` })
    );
    expect(db.updateTransmission).toHaveBeenLastCalledWith(7, expect.objectContaining({ status: "delivered" }));
  });

  it("refuses an edited script that breaks the contract, and keeps it unvoiced", async () => {
    db.getTransmission.mockResolvedValue(row({ status: "draft_ready" }));
    await expect(approveTransmission(7, { ...goodScript, gift: "" })).rejects.toThrow();
    expect(tts.generateChunkedSpeech).not.toHaveBeenCalled();
  });

  it("stays approved when the voice fails, so the script is never lost", async () => {
    db.getTransmission.mockResolvedValue(row({ status: "draft_ready" }));
    tts.generateChunkedSpeech.mockRejectedValue(new Error("tts down"));
    await expect(approveTransmission(7, goodScript)).rejects.toThrow("tts down");
    expect(db.updateTransmission).toHaveBeenCalledWith(7, expect.objectContaining({ status: "approved" }));
    expect(db.updateTransmission).not.toHaveBeenCalledWith(7, expect.objectContaining({ status: "delivered" }));
  });
});

describe("playing by token", () => {
  it("answers null for a malformed token without touching the database", async () => {
    await expect(playTransmission("not-a-token")).resolves.toBeNull();
    expect(db.getTransmissionByToken).not.toHaveBeenCalled();
  });

  it("answers null for a draft, so it never leaves the server", async () => {
    db.getTransmissionByToken.mockResolvedValue(row({ status: "draft_ready", script: JSON.stringify(goodScript) }));
    await expect(playTransmission("a".repeat(64))).resolves.toBeNull();
  });

  it("plays a delivered one with a signed audio link", async () => {
    db.getTransmissionByToken.mockResolvedValue(
      row({ status: "delivered", script: JSON.stringify(goodScript), hasAudio: true, deliveredAt: new Date(0) })
    );
    await expect(playTransmission("a".repeat(64))).resolves.toMatchObject({
      title: "Where the Echo Rests",
      audioUrl: `/api/transmissions/${"a".repeat(64)}/audio`,
      serial: "TX-P-007",
    });
  });
});

it("makes 64-hex tokens", () => {
  expect(newToken()).toMatch(/^[a-f0-9]{64}$/);
  expect(newToken()).not.toBe(newToken());
});

describe("fixes from the final review", () => {
  it("records a capture PayPal holds as pending, so Vos sees it before approving", async () => {
    db.getTransmission.mockResolvedValueOnce(row());
    db.getTransmission.mockResolvedValue(row({ status: "requested" }));
    paypal.captureReadingOrder.mockResolvedValue({ captureId: "CAP1", pending: true });
    await captureFoundersReading({ id: 3 }, 7);
    expect(db.updateTransmission).toHaveBeenCalledWith(
      7,
      expect.objectContaining({ status: "requested", paypalCaptureId: "CAP1", failureReason: expect.stringMatching(/pending/i) })
    );
  });

  it("lets Vos re-check a stuck payment from admin, whoever's row it is", async () => {
    db.getTransmission.mockResolvedValueOnce(row({ userId: 99 }));
    db.getTransmission.mockResolvedValue(row({ userId: 99, status: "requested" }));
    paypal.captureReadingOrder.mockResolvedValue({ captureId: "CAP1", pending: false });
    await expect(recheckPayment(7)).resolves.toEqual({ status: "requested" });
    expect(paypal.captureReadingOrder).toHaveBeenCalledWith({ transmissionId: 7, paypalOrderId: "ORDER1", priceEur: 10 });
  });

  it("resends without re-voicing when a voiced transmission is approved again", async () => {
    db.getTransmission.mockResolvedValue(
      row({ status: "voiced", audioBase64: "bXAz", script: JSON.stringify(goodScript) })
    );
    await approveTransmission(7, goodScript);
    expect(tts.generateChunkedSpeech).not.toHaveBeenCalled();
    expect(mailer.sendTransmissionDeliveryEmail).toHaveBeenCalled();
    expect(db.updateTransmission).toHaveBeenLastCalledWith(7, expect.objectContaining({ status: "delivered" }));
  });

  it("marks failed, with the reason, when anything before the model throws", async () => {
    db.getTransmission.mockResolvedValue(row({ status: "requested" }));
    users.getUserById.mockRejectedValue(new Error("db down"));
    await generateScript(7);
    expect(db.updateTransmission).toHaveBeenLastCalledWith(7, { status: "failed", failureReason: "db down" });
  });

  it("keeps the admin queue to what needs Vos, newest delivered last, stuck payments visible", () => {
    const now = new Date("2026-10-11T12:00:00Z");
    const d = (iso: string) => new Date(iso);
    const rows = [
      row({ id: 1, status: "delivered", deliveredAt: d("2026-08-01T00:00:00Z"), createdAt: d("2026-07-30T00:00:00Z") }),
      row({ id: 2, status: "delivered", deliveredAt: d("2026-10-10T00:00:00Z"), createdAt: d("2026-10-09T00:00:00Z") }),
      row({ id: 3, status: "draft_ready", createdAt: d("2026-01-01T00:00:00Z") }),
      row({ id: 4, status: "pending_payment", paypalOrderId: "ORDER4", createdAt: d("2026-10-10T00:00:00Z") }),
      row({ id: 5, status: "pending_payment", paypalOrderId: null, createdAt: d("2026-10-10T00:00:00Z") }),
      row({ id: 6, status: "pending_payment", paypalOrderId: "ORDER6", createdAt: d("2026-09-01T00:00:00Z") }),
      row({ id: 7, status: "requested", createdAt: d("2026-10-11T00:00:00Z") }),
    ];
    expect(adminQueue(rows as never, now).map(r => r.id)).toEqual([3, 4, 7, 2]);
  });
});

it("never writes a transmission that has not been paid for, even from admin", async () => {
  db.getTransmission.mockResolvedValue(row({ status: "pending_payment" }));
  await expect(regenerateTransmission(7)).rejects.toThrow(/paid/i);
  expect(llm.invokeLLM).not.toHaveBeenCalled();
  expect(db.updateTransmission).not.toHaveBeenCalled();
});

describe("a test transmission for Vos", () => {
  it("writes a Mirror for the admin's own account, unpaid and outside the launch count", async () => {
    umm.buildStaticSignatureContext.mockResolvedValue("Type: Resonator");
    db.insertTransmission.mockImplementation(async v => ({ ...v, id: 21 }));
    db.getTransmission.mockResolvedValue(row({ id: 21, status: "requested", priceEur: null }));
    llm.invokeLLM.mockResolvedValue({ choices: [{ message: { content: JSON.stringify(goodScript) } }], model: "m" });

    await expect(createTestTransmission({ id: 3 })).resolves.toEqual({ id: 21 });
    const values = db.insertTransmission.mock.calls[0][0];
    expect(values).toMatchObject({ userId: 3, kind: "mirror", source: "purchase", status: "requested" });
    expect(values.priceEur ?? null).toBeNull();
    expect(values.paidAt ?? null).toBeNull();
    expect(paypal.createReadingOrder).not.toHaveBeenCalled();
  });

  it("needs a saved signature, like a real reading", async () => {
    umm.buildStaticSignatureContext.mockResolvedValue("");
    await expect(createTestTransmission({ id: 3 })).rejects.toThrow(/signature/i);
    expect(db.insertTransmission).not.toHaveBeenCalled();
  });
});

describe("the voice, kept on the row", () => {
  it("never delivers without a voice", async () => {
    db.getTransmission.mockResolvedValue(row({ status: "draft_ready" }));
    tts.generateChunkedSpeech.mockResolvedValue("");
    await expect(approveTransmission(7, goodScript)).rejects.toThrow(/voice/i);
    expect(db.updateTransmission).not.toHaveBeenCalledWith(7, expect.objectContaining({ status: "delivered" }));
  });

  it("lets a delivered transmission that has no voice be approved again, and voices it", async () => {
    db.getTransmission.mockResolvedValue(row({ status: "delivered", script: JSON.stringify(goodScript), audioBase64: null }));
    tts.generateChunkedSpeech.mockResolvedValue(Buffer.from("mp3").toString("base64"));
    await approveTransmission(7, goodScript);
    expect(tts.generateChunkedSpeech).toHaveBeenCalled();
    expect(db.updateTransmission).toHaveBeenLastCalledWith(7, expect.objectContaining({ status: "delivered" }));
  });

  it("still refuses a delivered transmission that has its voice", async () => {
    db.getTransmission.mockResolvedValue(row({ status: "delivered", script: JSON.stringify(goodScript), audioBase64: "bXAz" }));
    await expect(approveTransmission(7, goodScript)).rejects.toThrow();
  });

  it("serves the audio of a delivered transmission, and nothing for a draft or a bad token", async () => {
    await expect(transmissionAudio("nope")).resolves.toBeNull();
    db.getAudioByToken.mockResolvedValueOnce({ status: "draft_ready", audioBase64: "bXAz" });
    await expect(transmissionAudio("a".repeat(64))).resolves.toBeNull();
    db.getAudioByToken.mockResolvedValueOnce({ status: "delivered", audioBase64: Buffer.from("mp3").toString("base64") });
    await expect(transmissionAudio("a".repeat(64))).resolves.toEqual(Buffer.from("mp3"));
  });
});

describe("what the Seeker brings to the reading", () => {
  it("keeps their words and their consent on the row, trimmed", async () => {
    umm.buildStaticSignatureContext.mockResolvedValue("Type: Resonator");
    db.countPaidPurchases.mockResolvedValue(0);
    db.insertTransmission.mockImplementation(async v => ({ ...v, id: 7 }));
    paypal.createReadingOrder.mockResolvedValue({ paypalOrderId: "ORDER1", approveUrl: "https://paypal.test/pay" });
    await orderFoundersReading({ id: 3 }, { intention: "  I am leaving a city I loved.  ", useMemories: true });
    expect(db.insertTransmission).toHaveBeenCalledWith(
      expect.objectContaining({ intention: "I am leaving a city I loved.", useMemories: true })
    );
  });

  it("writes from what ORIEL remembers only when the Seeker agreed", async () => {
    umm.buildStaticSignatureContext.mockResolvedValue("Type: Resonator");
    memory.getRelevantMemories.mockResolvedValue([{ content: "Is changing careers toward music" }]);
    llm.invokeLLM.mockResolvedValue({ choices: [{ message: { content: "{}" } }], model: "m" });

    db.getTransmission.mockResolvedValue(row({ status: "requested", useMemories: true, intention: "Leaving" }));
    await generateScript(7);
    const withConsent = llm.invokeLLM.mock.calls[0][0].messages[0].content as string;
    expect(withConsent).toContain("Is changing careers toward music");
    expect(withConsent).toContain("Leaving");

    llm.invokeLLM.mockClear();
    memory.getRelevantMemories.mockClear();
    db.getTransmission.mockResolvedValue(row({ status: "requested", useMemories: false }));
    await generateScript(7);
    expect(memory.getRelevantMemories).not.toHaveBeenCalled();
    expect(llm.invokeLLM.mock.calls[0][0].messages[0].content).not.toContain("Is changing careers toward music");
  });

  it("lets Vos try both on his own test transmission", async () => {
    umm.buildStaticSignatureContext.mockResolvedValue("Type: Resonator");
    db.insertTransmission.mockImplementation(async v => ({ ...v, id: 22 }));
    db.getTransmission.mockResolvedValue(row({ id: 22, status: "requested" }));
    llm.invokeLLM.mockResolvedValue({ choices: [{ message: { content: "{}" } }], model: "m" });
    await createTestTransmission({ id: 3 }, { intention: "A test", useMemories: true });
    expect(db.insertTransmission).toHaveBeenCalledWith(expect.objectContaining({ intention: "A test", useMemories: true }));
  });
});

it("gives ORIEL only what the Seeker said, never what was inferred", async () => {
  umm.buildStaticSignatureContext.mockResolvedValue("Type: Resonator");
  memory.getRelevantMemories.mockResolvedValue([
    { content: "Has a black cat called Umbra", source: "conversation", category: "fact" },
    { content: "Seems anxious about money", source: "inferred", category: "pattern" },
    { content: "Tends to avoid conflict", source: "conversation", category: "pattern" },
  ]);
  llm.invokeLLM.mockResolvedValue({ choices: [{ message: { content: "{}" } }], model: "m" });
  db.getTransmission.mockResolvedValue(row({ status: "requested", useMemories: true }));
  await generateScript(7);
  const prompt = llm.invokeLLM.mock.calls[0][0].messages[0].content as string;
  expect(prompt).toContain("Has a black cat called Umbra");
  expect(prompt).not.toContain("Seems anxious about money");
  expect(prompt).not.toContain("Tends to avoid conflict");
});

describe("finding the memories that answer what the Seeker wrote", () => {
  const prompt = () => llm.invokeLLM.mock.calls[0][0].messages[0].content as string;

  beforeEach(() => {
    umm.buildStaticSignatureContext.mockResolvedValue("Type: Resonator");
    llm.invokeLLM.mockResolvedValue({ choices: [{ message: { content: "{}" } }], model: "m" });
  });

  it("searches by the meaning of their words, and puts those memories first", async () => {
    db.getTransmission.mockResolvedValue(row({ status: "requested", useMemories: true, intention: "I miss the city I left" }));
    mindmemos.searchMemoryHits.mockResolvedValue([{ cloudId: "c1", officialMemoryId: 41 }]);
    memory.getMemoriesByIds.mockResolvedValue([{ id: 41, content: "Lived six years in Lisbon", source: "conversation", category: "fact" }]);
    memory.getRelevantMemories.mockResolvedValue([{ id: 9, content: "Has a black cat", source: "conversation", category: "fact" }]);

    await generateScript(7);
    expect(mindmemos.searchMemoryHits).toHaveBeenCalledWith(3, "I miss the city I left", expect.anything(), expect.any(Number));
    expect(memory.getMemoriesByIds).toHaveBeenCalledWith(3, [41]);
    expect(prompt().indexOf("Lived six years in Lisbon")).toBeLessThan(prompt().indexOf("Has a black cat"));
  });

  it("falls back to the most important memories when the search fails", async () => {
    db.getTransmission.mockResolvedValue(row({ status: "requested", useMemories: true, intention: "Anything" }));
    mindmemos.searchMemoryHits.mockRejectedValue(new Error("MindMemOS down"));
    memory.getRelevantMemories.mockResolvedValue([{ id: 9, content: "Has a black cat", source: "conversation", category: "fact" }]);
    await generateScript(7);
    expect(prompt()).toContain("Has a black cat");
  });

  it("does not search when they wrote nothing", async () => {
    db.getTransmission.mockResolvedValue(row({ status: "requested", useMemories: true, intention: null }));
    memory.getRelevantMemories.mockResolvedValue([{ id: 9, content: "Has a black cat", source: "conversation", category: "fact" }]);
    await generateScript(7);
    expect(mindmemos.searchMemoryHits).not.toHaveBeenCalled();
    expect(prompt()).toContain("Has a black cat");
  });
});

describe("held for care: a crisis in the Seeker's own words", () => {
  const crisisRow = (over: Record<string, unknown> = {}) =>
    row({ status: "requested", intention: "I don't want to be here anymore", paypalCaptureId: "CAP1", priceEur: 19, ...over });
  const crisis = () =>
    llm.invokeLLM.mockResolvedValueOnce(answer(goodScript)).mockResolvedValueOnce(answer({ flags: ["crisis"] }));

  beforeEach(() => umm.buildStaticSignatureContext.mockResolvedValue("Type: Resonator"));

  it("holds at once, refunds in full, tells the Seeker why, and never sends or keeps the reading", async () => {
    db.getTransmission.mockResolvedValue(crisisRow());
    crisis();
    paypal.refundCapture.mockResolvedValue({ refundId: "REF1", pending: false });
    await generateScript(7);

    expect(llm.invokeLLM).toHaveBeenCalledTimes(2); // a rewrite cannot answer a crisis
    expect(db.updateTransmission).toHaveBeenCalledWith(7, {
      status: "held",
      script: null,
      failureReason: "Held by the guard: crisis",
    });
    expect(paypal.refundCapture).toHaveBeenCalledWith({ captureId: "CAP1", requestId: "transmission-refund-7" });
    expect(db.updateTransmission).toHaveBeenCalledWith(7, { refundId: "REF1", refundedAt: expect.any(Date) });
    expect(mailer.sendCareHoldEmail).toHaveBeenCalledWith({
      email: "m@example.com",
      name: "Maria",
      payment: { kind: "refunded", amountEur: 19 },
    });
    expect(mailer.sendOwnerHoldNotice).toHaveBeenCalledWith({ id: 7, refund: "done", amountEur: 19, careEmail: "sent" });
    expect(mailer.sendTransmissionDeliveryEmail).not.toHaveBeenCalled();
    expect(tts.generateChunkedSpeech).not.toHaveBeenCalled();
    expect(db.updateTransmission).not.toHaveBeenCalledWith(7, expect.objectContaining({ status: "failed" }));
  });

  it("frees a held Transmission 2027's slot, so it can be ordered again", async () => {
    db.getTransmission.mockResolvedValue(crisisRow({ kind: "year", period: "2027" }));
    const yearScript = { ...goodScript, threshold: `${words(400)}.`, gift: `${words(200)}. What will you carry?` };
    llm.invokeLLM.mockResolvedValueOnce(answer(yearScript)).mockResolvedValueOnce(answer({ flags: ["crisis"] }));
    paypal.refundCapture.mockResolvedValue({ refundId: "REF1", pending: false });
    await generateScript(7);
    expect(db.updateTransmission).toHaveBeenCalledWith(7, expect.objectContaining({ status: "held", period: null }));
  });

  it("refunds nothing on a gift or a test, and says nothing was charged", async () => {
    db.getTransmission.mockResolvedValue(crisisRow({ paypalCaptureId: null, priceEur: null }));
    crisis();
    await generateScript(7);
    expect(paypal.refundCapture).not.toHaveBeenCalled();
    expect(mailer.sendCareHoldEmail).toHaveBeenCalledWith(expect.objectContaining({ payment: { kind: "free" } }));
    expect(mailer.sendOwnerHoldNotice).toHaveBeenCalledWith(expect.objectContaining({ refund: "none" }));
  });

  it("stays held when the refund fails, still tells the Seeker, and leaves it for Retry", async () => {
    db.getTransmission.mockResolvedValue(crisisRow());
    crisis();
    paypal.refundCapture.mockRejectedValue(new Error("PayPal refund failed (500)"));
    await expect(generateScript(7)).resolves.toBeUndefined();
    expect(mailer.sendCareHoldEmail).toHaveBeenCalledWith(
      expect.objectContaining({ payment: { kind: "refunding", amountEur: 19 } })
    );
    expect(db.updateTransmission).toHaveBeenLastCalledWith(7, {
      failureReason: expect.stringMatching(/refund failed.*Retry/),
    });
    expect(db.updateTransmission).not.toHaveBeenCalledWith(7, expect.objectContaining({ status: "failed" }));
    expect(mailer.sendOwnerHoldNotice).toHaveBeenCalledWith(expect.objectContaining({ refund: "failed" }));
  });

  it("keeps the refund when the care email fails", async () => {
    db.getTransmission.mockResolvedValue(crisisRow());
    crisis();
    paypal.refundCapture.mockResolvedValue({ refundId: "REF1", pending: false });
    mailer.sendCareHoldEmail.mockRejectedValue(new Error("smtp down"));
    await generateScript(7);
    expect(db.updateTransmission).toHaveBeenCalledWith(7, { refundId: "REF1", refundedAt: expect.any(Date) });
    expect(db.updateTransmission).toHaveBeenLastCalledWith(7, {
      failureReason: expect.stringMatching(/care email failed/),
    });
    expect(db.updateTransmission).not.toHaveBeenCalledWith(7, expect.objectContaining({ status: "failed" }));
  });

  it("retries only what failed: the refund once, the email once", async () => {
    db.getTransmission.mockResolvedValue(
      row({ status: "held", paypalCaptureId: "CAP1", priceEur: 19, refundedAt: null, careEmailedAt: new Date() })
    );
    paypal.refundCapture.mockResolvedValue({ refundId: "REF1", pending: false });
    await retryCareHold(7);
    expect(paypal.refundCapture).toHaveBeenCalledTimes(1);
    expect(mailer.sendCareHoldEmail).not.toHaveBeenCalled();
    expect(db.updateTransmission).toHaveBeenLastCalledWith(7, { failureReason: "Held by the guard: crisis" });
  });

  it("refuses Retry on anything not held", async () => {
    db.getTransmission.mockResolvedValue(row({ status: "failed" }));
    await expect(retryCareHold(7)).rejects.toThrow(/held/);
    expect(paypal.refundCapture).not.toHaveBeenCalled();
  });

  it("is never written again, nor approved by hand", async () => {
    db.getTransmission.mockResolvedValue(row({ status: "held" }));
    await expect(regenerateTransmission(7)).rejects.toThrow(/never written again/);
    expect(llm.invokeLLM).not.toHaveBeenCalled();
    await expect(approveTransmission(7, goodScript)).rejects.toThrow(/held/);
    expect(tts.generateChunkedSpeech).not.toHaveBeenCalled();
  });

  it("leaves the admin queue a month after it is settled, and stays while a refund is owed", () => {
    const now = new Date("2026-12-05T12:00:00Z");
    const d = (iso: string) => new Date(iso);
    const rows = [
      row({ id: 1, status: "held", createdAt: d("2026-10-01T00:00:00Z"), refundedAt: d("2026-10-01T00:00:00Z"), careEmailedAt: d("2026-10-01T00:00:00Z"), paypalCaptureId: "C1", priceEur: 19 }),
      row({ id: 2, status: "held", createdAt: d("2026-10-01T00:00:00Z"), refundedAt: null, careEmailedAt: d("2026-10-01T00:00:00Z"), paypalCaptureId: "C2", priceEur: 19 }),
      row({ id: 3, status: "held", createdAt: d("2026-12-04T00:00:00Z"), refundedAt: d("2026-12-04T00:00:00Z"), careEmailedAt: d("2026-12-04T00:00:00Z"), paypalCaptureId: "C3", priceEur: 19 }),
    ];
    expect(adminQueue(rows as never, now).map(r => r.id)).toEqual([2, 3]);
  });
});
