/**
 * Personal transmissions, from order to play. ORIEL writes, Vos approves,
 * the voice is generated, the Seeker plays it at /t/:token.
 */
import { randomBytes } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { ENV } from "./_core/env";
import { invokeLLM } from "./_core/llm";
import { parseModelJson } from "./_core/json";
import {
  sendCareHoldEmail,
  sendOwnerHoldNotice,
  sendTransmissionDeliveryEmail,
  type CarePayment,
} from "./_core/mailer";
import { generateChunkedSpeech, ORIEL_VOICES } from "./oriel-tts-chain";
import { buildStaticSignatureContext } from "./oriel-umm";
import { codonAtLongitude } from "./daily-codon";
import { bodyLongitudeAtUtc, PLANETS } from "./ephemeris-service";
import { getLatestStaticSignature, getUserById } from "./db";
import { getMemoriesByIds, getRelevantMemories } from "./oriel-memory";
import { mindMemOSConfigFromEnv, searchMemoryHits } from "./oriel-mindmemos";
import * as tdb from "./transmission-db";
import {
  capturePaypalOrder,
  captureReadingOrder,
  createPaypalOrder,
  createReadingOrder,
  refundCapture,
} from "./founders-reading-paypal";
import { foundersReadingPrice, launchSeatsLeft } from "../shared/founders-reading";
import { TRANSMISSION_2027, transmission2027Open, transmission2027Price } from "../shared/transmission-2027";
import { openPlan } from "../shared/supporter-standing";
import { supporterKind } from "../shared/supporter-access";
import { guardTransmission, holdsWithoutRetry } from "./transmission-guard";

/**
 * Private: a transmission for one person. No person reads it, not even in
 * /admin (decided with Vos, 2026-12-05); only its status and the guard's
 * reason are shown. The monthly Echo, written for no one, stays readable,
 * and so do Vos's own tests.
 */
export function isPrivate(row: { kind: string; userId: number | null }, viewerId?: number): boolean {
  return row.kind !== "echo" && row.userId !== null && row.userId !== viewerId;
}

/**
 * Transmission 2027's lower price: an open Garden or Deep Garden, or an open
 * supporter key (a patron who gives by PayPal directly, often more than a
 * Garden). Decided with Vos, 2026-12-05. A lapsed key pays full price.
 */
function supporterPrice(user: Parameters<typeof openPlan>[0]): boolean {
  return supporterKind(user) !== null;
}
import { yearMeetings, yearPromptLines, yearSpans, type SignatureActivation } from "./year-transits";
import {
  buildTransmissionPrompt,
  firstName,
  isValidScript,
  spokenText,
  type SeekerContext,
  type TransmissionKind,
  type TransmissionScript,
} from "../shared/transmission-script";
import type { PersonalTransmission } from "../drizzle/schema";

export const TRANSMISSION_DUE_HOURS = 48;
const TOKEN = /^[a-f0-9]{64}$/;

const siteUrl = () => (ENV.appBaseUrl || "https://orielsignal.space").replace(/\/+$/, "");
export const newToken = () => randomBytes(32).toString("hex");
export const playUrl = (token: string) => `${siteUrl()}/t/${token}`;

/** Sun and Moon now; null if the ephemeris is unavailable. */
async function monthCodons() {
  try {
    const now = new Date();
    return {
      sun: codonAtLongitude(await bodyLongitudeAtUtc(PLANETS.SUN, now)),
      moon: codonAtLongitude(await bodyLongitudeAtUtc(PLANETS.MOON, now)),
    };
  } catch (error) {
    console.warn("[transmissions] month codons unavailable:", error);
    return { sun: null, moon: null };
  }
}

/** The year's sky and where it meets this Seeker's own Codons. */
async function yearContext(userId: number): Promise<string> {
  const year = TRANSMISSION_2027.year;
  const sig = await getLatestStaticSignature(userId);
  const activations = (sig && "activations" in sig && Array.isArray(sig.activations)
    ? sig.activations
    : []) as SignatureActivation[];
  const spans = await yearSpans(year);
  return yearPromptLines(year, spans, yearMeetings(spans, activations));
}

async function seekerFor(row: PersonalTransmission): Promise<SeekerContext> {
  const month =
    row.kind === "mirror" || row.kind === "year" ? { sun: null, moon: null } : await monthCodons();
  if (row.kind === "echo" || !row.userId) return { name: null, signature: "", ...month };
  const user = await getUserById(row.userId);
  return {
    name: firstName(user?.name),
    signature: await buildStaticSignatureContext(row.userId),
    ...month,
    intention: row.intention,
    // Only with the Seeker's consent, given at the order.
    memories: row.useMemories ? await rememberedThemes(row.userId, row.intention) : [],
    year: row.kind === "year" ? await yearContext(row.userId) : undefined,
    birthday: /^B\d{4}$/.test(row.period ?? ""),
  };
}

/**
 * What ORIEL keeps of a Seeker's conversations. When they wrote something at
 * the order, MindMemOS finds the memories closest in meaning to it and those
 * come first; the most important memories fill the rest. Every hit is read
 * back from TiDB for this user, never trusted from the index.
 */
async function rememberedThemes(userId: number, intention?: string | null): Promise<string[]> {
  let related: Awaited<ReturnType<typeof getMemoriesByIds>> = [];
  if (intention?.trim()) {
    try {
      const hits = await searchMemoryHits(userId, intention.trim(), mindMemOSConfigFromEnv(), 6);
      const ids = hits.map(h => h.officialMemoryId).filter((id): id is number => typeof id === "number");
      related = await getMemoriesByIds(userId, ids);
    } catch (error) {
      console.warn("[transmissions] MindMemOS search failed; using the most important memories:", error);
    }
  }
  const important = await getRelevantMemories(userId, 12);
  const seen = new Set<number>();
  // ORIEL: recognition is not mind-reading. Only what the Seeker said, never
  // what was inferred about them or read between the lines.
  return [...related, ...important]
    .filter(m => (seen.has(m.id) ? false : (seen.add(m.id), true)))
    .filter(m => m.source !== "inferred" && m.category !== "pattern")
    .map(m => m.content.trim())
    .filter(Boolean)
    .slice(0, 12)
    .map(c => c.slice(0, 240));
}

/** What the Seeker brings to a reading: their words, and whether ORIEL may draw on its memories. */
export interface ReadingInput {
  intention?: string | null;
  useMemories?: boolean;
}

const cleanInput = (input: ReadingInput = {}) => ({
  intention: input.intention?.trim().slice(0, 600) || null,
  useMemories: Boolean(input.useMemories),
});

// ── Founder's Reading ────────────────────────────────────────────────────

export async function foundersReadingStatus() {
  const paid = await tdb.countPaidPurchases();
  const seatsLeft = launchSeatsLeft(paid);
  return { priceEur: foundersReadingPrice(paid), seatsLeft, launch: seatsLeft > 0 };
}

export async function orderFoundersReading(user: { id: number }, input: ReadingInput = {}) {
  if (!(await buildStaticSignatureContext(user.id))) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "Prepare your signature first, so ORIEL has something true to read.",
    });
  }
  const priceEur = foundersReadingPrice(await tdb.countPaidPurchases());
  const row = await tdb.insertTransmission({
    userId: user.id,
    kind: "mirror",
    source: "purchase",
    status: "pending_payment",
    accessToken: newToken(),
    priceEur,
    ...cleanInput(input),
  });
  const { paypalOrderId, approveUrl } = await createReadingOrder({
    transmissionId: row.id,
    priceEur,
    returnUrl: `${siteUrl()}/founders-reading?reading=return&id=${row.id}`,
    cancelUrl: `${siteUrl()}/founders-reading`,
  });
  await tdb.updateTransmission(row.id, { paypalOrderId });
  return { transmissionId: row.id, approveUrl };
}

/** Idempotent: a refresh after return answers the current state. */
export async function captureFoundersReading(user: { id: number }, transmissionId: number) {
  const row = await tdb.getTransmission(transmissionId);
  if (!row || row.userId !== user.id || row.source !== "purchase") {
    throw new TRPCError({ code: "NOT_FOUND", message: "No such reading." });
  }
  return settlePayment(row);
}

// ── Transmission 2027 ───────────────────────────────────────────────────

const yearCustomId = (id: number) => `transmission-2027-${id}`;

/** What the page shows: whether it is on sale, and this Seeker's price. */
export async function transmission2027Status(user: Parameters<typeof openPlan>[0] & { id: number } | null) {
  const open = transmission2027Open();
  const gardenOpen = Boolean(user && supporterPrice(user));
  const existing = user ? await tdb.getTransmissionForPeriod(user.id, TRANSMISSION_2027.period) : null;
  return {
    open,
    salesEnd: TRANSMISSION_2027.salesEnd,
    priceEur: transmission2027Price(gardenOpen),
    fullPriceEur: TRANSMISSION_2027.priceEur,
    gardenPriceEur: TRANSMISSION_2027.gardenPriceEur,
    gardenOpen,
    hasSignature: user ? Boolean(await buildStaticSignatureContext(user.id)) : false,
    /** Already paid for (or received): the page says so instead of selling it again. */
    received: Boolean(existing && existing.status !== "pending_payment"),
  };
}

/**
 * The price is the server's: Garden or Deep Garden open now gives the
 * Garden price, read from the user row, never from the client.
 */
export async function orderTransmission2027(
  user: Parameters<typeof openPlan>[0] & { id: number },
  input: ReadingInput = {}
) {
  if (!transmission2027Open()) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Transmission 2027 is no longer offered." });
  }
  if (!(await buildStaticSignatureContext(user.id))) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "Prepare your Static Signature first, so ORIEL has something true to read.",
    });
  }
  const priceEur = transmission2027Price(supporterPrice(user));
  const cleaned = cleanInput(input);
  let row = await tdb.getTransmissionForPeriod(user.id, TRANSMISSION_2027.period);
  if (row && row.status !== "pending_payment") {
    throw new TRPCError({ code: "CONFLICT", message: "Your Transmission 2027 is already on its way." });
  }
  if (row) {
    // An abandoned checkout: the same row, at today's price and words.
    await tdb.updateTransmission(row.id, { priceEur, ...cleaned });
  } else {
    row = await tdb.insertTransmission({
      userId: user.id,
      kind: "year",
      source: "purchase",
      period: TRANSMISSION_2027.period,
      status: "pending_payment",
      accessToken: newToken(),
      priceEur,
      ...cleaned,
    });
  }
  const { paypalOrderId, approveUrl } = await createPaypalOrder({
    customId: yearCustomId(row.id),
    description: "Transmission 2027 — a personal ORIEL reading of the year",
    priceEur,
    // The price is in the key: a retry at the same price is the same order,
    // a changed price (a Garden opened meanwhile) is a new one.
    requestId: `transmission-2027-create-${row.id}-${priceEur}`,
    returnUrl: `${siteUrl()}/transmission-2027?reading=return&id=${row.id}`,
    cancelUrl: `${siteUrl()}/transmission-2027`,
  });
  await tdb.updateTransmission(row.id, { paypalOrderId });
  return { transmissionId: row.id, approveUrl };
}

/** Idempotent, like the Founder's Reading capture. */
export async function captureTransmission2027(user: { id: number }, transmissionId: number) {
  const row = await tdb.getTransmission(transmissionId);
  if (!row || row.userId !== user.id || row.source !== "purchase" || row.kind !== "year") {
    throw new TRPCError({ code: "NOT_FOUND", message: "No such transmission." });
  }
  return settlePayment(row);
}

/**
 * Admin: a Mirror for Vos's own account, without payment, so the whole
 * path after PayPal (writing, approval, voice, email, player) can be
 * tried and heard. No price and no paidAt, so it never counts as a sale.
 */
export async function createTestTransmission(
  admin: { id: number },
  input: ReadingInput = {},
  kind: "mirror" | "year" = "mirror"
) {
  if (!(await buildStaticSignatureContext(admin.id))) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "Save your own signature first, at /complete-profile.",
    });
  }
  // No period: a test year never blocks Vos's own purchase of one.
  const row = await tdb.insertTransmission({
    userId: admin.id,
    kind,
    source: "purchase",
    status: "requested",
    accessToken: newToken(),
    ...cleanInput(input),
  });
  void generateScript(row.id).catch(error => console.error("[transmissions] test generate failed:", error));
  return { id: row.id };
}

/**
 * A Founder's Reading received as a ring gift (server/ring-gifts.ts): the
 * same path as a paid one after payment. No price and no paidAt, so it never
 * counts as a sale or takes a launch seat. The caller has checked the
 * signature exists.
 */
export async function startGiftReading(userId: number): Promise<{ id: number }> {
  const row = await tdb.insertTransmission({
    userId,
    kind: "mirror",
    source: "purchase",
    status: "requested",
    accessToken: newToken(),
  });
  void generateScript(row.id).catch(error => console.error("[transmissions] gift generate failed:", error));
  return { id: row.id };
}

/** Admin: re-check a payment that is stuck at pending_payment. */
export async function recheckPayment(transmissionId: number) {
  const row = await tdb.getTransmission(transmissionId);
  if (!row || row.source !== "purchase") {
    throw new TRPCError({ code: "NOT_FOUND", message: "No such reading." });
  }
  return settlePayment(row);
}

async function settlePayment(row: PersonalTransmission) {
  if (row.status !== "pending_payment") return { status: row.status };
  if (!row.paypalOrderId || !row.priceEur) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "This reading has no PayPal order." });
  }
  const { captureId, pending } =
    row.kind === "year"
      ? await capturePaypalOrder({
          customId: yearCustomId(row.id),
          paypalOrderId: row.paypalOrderId,
          priceEur: row.priceEur,
          requestId: `transmission-2027-capture-${row.id}`,
        })
      : await captureReadingOrder({
          transmissionId: row.id,
          paypalOrderId: row.paypalOrderId,
          priceEur: row.priceEur,
        });
  await tdb.updateTransmission(row.id, {
    status: "requested",
    paypalCaptureId: captureId,
    paidAt: new Date(),
    failureReason: pending
      ? "PayPal is holding this payment (capture PENDING). Check it has settled in PayPal before approving."
      : null,
  });
  void generateScript(row.id).catch(error => console.error("[transmissions] generate failed:", error));
  return { status: "requested" as const };
}

// ── Writing ──────────────────────────────────────────────────────────────

export async function generateScript(id: number): Promise<void> {
  try {
    await writeScript(id);
  } catch (error) {
    // Anything before the model (database, signature, user) must not leave
    // the row at "requested" with no reason; Vos sees it and can Regenerate.
    const reason = error instanceof Error ? error.message : String(error);
    console.error(`[transmissions] generate ${id} failed:`, error);
    await tdb.updateTransmission(id, { status: "failed", failureReason: reason });
  }
}

async function writeScript(id: number): Promise<void> {
  const row = await tdb.getTransmission(id);
  if (!row) return;
  const seeker = await seekerFor(row);
  const kind = row.kind as TransmissionKind;
  let lastError = "the model returned an invalid script";
  let crisis = false;

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await invokeLLM({
        temperature: 0.8,
        maxTokens: kind === "year" ? 3000 : 1400,
        messages: [{ role: "user", content: buildTransmissionPrompt(kind, seeker) }],
        responseFormat: { type: "json_object" },
      });
      const raw = res.choices?.[0]?.message?.content;
      const parsed = parseModelJson<unknown>(typeof raw === "string" ? raw : JSON.stringify(raw));
      if (isValidScript(kind, parsed, seeker.name)) {
        // The monthly Echo speaks to no one in particular: Vos still reads it.
        if (!isPrivate(row)) {
          await tdb.updateTransmission(id, { status: "draft_ready", script: JSON.stringify(parsed), failureReason: null });
          return;
        }
        // A personal one is read by no person: the guard checks it, and it
        // is voiced and sent at once. A rejected draft is not kept.
        const verdict = await guardTransmission(parsed, row.intention);
        if (verdict.pass) {
          await tdb.updateTransmission(id, { status: "draft_ready", script: JSON.stringify(parsed), failureReason: null });
          await approveTransmission(id, parsed);
          return;
        }
        lastError = `Held by the guard: ${verdict.flags.join(", ")}`;
        console.warn(`[transmissions] attempt ${attempt + 1} for ${id} held by the guard: ${verdict.flags.join(", ")}`);
        if (holdsWithoutRetry(verdict)) {
          crisis = true;
          break;
        }
        continue;
      }
      console.warn(`[transmissions] attempt ${attempt + 1} for ${id} broke the contract`);
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
      console.warn(`[transmissions] attempt ${attempt + 1} for ${id} failed:`, error);
    }
  }
  if (crisis) return holdForCare(row);
  await tdb.updateTransmission(id, { status: "failed", failureReason: lastError, script: null });
}

// ── Held for care ────────────────────────────────────────────────────────

const HELD_REASON = "Held by the guard: crisis";

/**
 * The guard found a crisis in the Seeker's own words. The reading is never
 * sent or written again; the Seeker is refunded in full and told why, with
 * help lines; Vos is told the state, never the words (decided with Vos,
 * 2026-12-05). A held year frees its slot, so it can be ordered again.
 */
async function holdForCare(row: PersonalTransmission): Promise<void> {
  await tdb.updateTransmission(row.id, {
    status: "held",
    script: null,
    failureReason: HELD_REASON,
    ...(row.kind === "year" ? { period: null } : {}),
  });
  await careForHeld(row);
}

/** Refund and care email, each done once; what failed is left for Retry. Never throws. */
async function careForHeld(row: PersonalTransmission): Promise<void> {
  const problems: string[] = [];
  const paid = Boolean(row.paypalCaptureId && row.priceEur);
  let refunded = Boolean(row.refundedAt);
  if (paid && !refunded) {
    try {
      const { refundId } = await refundCapture({
        captureId: row.paypalCaptureId!,
        requestId: `transmission-refund-${row.id}`,
      });
      await tdb.updateTransmission(row.id, { refundId, refundedAt: new Date() });
      refunded = true;
    } catch (error) {
      console.error(`[transmissions] refund for held ${row.id} failed:`, error);
      problems.push("the refund failed");
    }
  }

  let careEmail: "sent" | "failed" | "no address" = "sent";
  if (!row.careEmailedAt) {
    try {
      const user = row.userId ? await getUserById(row.userId) : null;
      if (!user?.email) {
        careEmail = "no address";
      } else {
        const payment: CarePayment = !paid
          ? { kind: "free" }
          : { kind: refunded ? "refunded" : "refunding", amountEur: row.priceEur! };
        await sendCareHoldEmail({ email: user.email, name: firstName(user.name), payment });
        await tdb.updateTransmission(row.id, { careEmailedAt: new Date() });
      }
    } catch (error) {
      console.error(`[transmissions] care email for held ${row.id} failed:`, error);
      careEmail = "failed";
      problems.push("the care email failed");
    }
  }

  try {
    await tdb.updateTransmission(row.id, {
      failureReason: problems.length ? `${HELD_REASON}. ${problems.join(" and ")}: press Retry.` : HELD_REASON,
    });
    await sendOwnerHoldNotice({
      id: row.id,
      refund: !paid ? "none" : refunded ? "done" : "failed",
      amountEur: row.priceEur ?? null,
      careEmail,
    });
  } catch (error) {
    console.error(`[transmissions] notice for held ${row.id} failed:`, error);
  }
}

/** Admin: retry what failed for a held transmission (the refund, the care email). */
export async function retryCareHold(id: number): Promise<void> {
  const row = await tdb.getTransmission(id);
  if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "No such transmission." });
  if (row.status !== "held") {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Only a held transmission has a refund and care email to retry." });
  }
  await careForHeld(row);
}

/** Admin: write again. Never for an unpaid order, never over a delivered or held one. */
export async function regenerateTransmission(id: number): Promise<void> {
  const row = await tdb.getTransmission(id);
  if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "No such transmission." });
  if (row.status === "pending_payment") {
    throw new TRPCError({ code: "BAD_REQUEST", message: "This reading has not been paid for yet. Re-check the payment first." });
  }
  if (row.status === "delivered") {
    throw new TRPCError({ code: "BAD_REQUEST", message: "This transmission was already delivered." });
  }
  if (row.status === "held") {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Held for care: it is never written again. The Seeker was refunded and told why.",
    });
  }
  await tdb.updateTransmission(id, { status: "requested", failureReason: null });
  await generateScript(id);
}

// ── Approving, voicing, delivering ───────────────────────────────────────

export async function approveTransmission(id: number, script: unknown): Promise<void> {
  const row = await tdb.getTransmission(id);
  if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "No such transmission." });
  // A delivered transmission without its voice (stored before the voice
  // lived on the row) may be approved again, and is voiced this time.
  const voiceless = row.status === "delivered" && !row.audioBase64;
  if (!voiceless && !["draft_ready", "approved", "voiced", "failed"].includes(row.status)) {
    throw new TRPCError({ code: "BAD_REQUEST", message: `Cannot approve a ${row.status} transmission.` });
  }
  const user = row.userId ? await getUserById(row.userId) : null;
  const name = row.kind === "echo" ? null : firstName(user?.name);
  if (!isValidScript(row.kind as TransmissionKind, script, name)) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "The script breaks the transmission contract." });
  }
  const valid = script as TransmissionScript;
  const alreadyVoiced =
    row.status === "voiced" && Boolean(row.audioBase64) && row.script === JSON.stringify(valid);

  // Voiced already (only the email failed): send again without paying for
  // the voice twice. Otherwise voice it; if that fails the row stays
  // approved and Approve can be pressed again.
  if (!alreadyVoiced) {
    await tdb.updateTransmission(id, { status: "approved", script: JSON.stringify(valid), approvedAt: new Date() });
    const audio = await generateChunkedSpeech(spokenText(valid), ORIEL_VOICES.deep);
    // The voice is kept on the row (MP3, base64): no object storage to be
    // missing, and a transmission is never delivered silent.
    if (!audio) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "The voice came back empty." });
    await tdb.updateTransmission(id, { status: "voiced", audioBase64: audio });
  }

  if (user?.email) {
    await sendTransmissionDeliveryEmail({
      email: user.email,
      name,
      title: valid.title,
      url: playUrl(row.accessToken),
    });
  }
  await tdb.updateTransmission(id, { status: "delivered", deliveredAt: new Date() });
}

// ── The admin queue ──────────────────────────────────────────────────────

const DAY = 86_400_000;

/**
 * What needs Vos: everything not yet done (oldest first), payments stuck
 * after PayPal approval in the last week, then what was done in the last
 * month (newest first). Done is delivered, or held with its refund and care
 * email through. Unbounded on purpose: a cap hid new requests.
 */
type QueueRow = Pick<
  PersonalTransmission,
  | "status"
  | "paypalOrderId"
  | "paypalCaptureId"
  | "priceEur"
  | "createdAt"
  | "deliveredAt"
  | "refundedAt"
  | "careEmailedAt"
>;

/** When a transmission stopped needing Vos, or null while it still does. */
export function doneAt(r: QueueRow): Date | null {
  if (r.status === "delivered") return r.deliveredAt;
  if (r.status !== "held") return null;
  const refundOwed = Boolean(r.paypalCaptureId && r.priceEur) && !r.refundedAt;
  return refundOwed ? null : r.careEmailedAt;
}

export function adminQueue<T extends QueueRow>(rows: T[], now: Date): T[] {
  const age = (d: Date | null) => (d ? now.getTime() - new Date(d).getTime() : Infinity);
  const waiting = rows
    .filter(r =>
      r.status === "pending_payment"
        ? Boolean(r.paypalOrderId) && age(r.createdAt) <= 7 * DAY
        : r.status !== "delivered" && !doneAt(r)
    )
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  const done = rows
    .filter(r => doneAt(r) && age(doneAt(r)) <= 30 * DAY)
    .sort((a, b) => new Date(doneAt(b)!).getTime() - new Date(doneAt(a)!).getTime());
  return [...waiting, ...done];
}

// ── Playing ──────────────────────────────────────────────────────────────

export async function playTransmission(token: string) {
  if (!TOKEN.test(token)) return null;
  const row = await tdb.getTransmissionByToken(token);
  if (!row || row.status !== "delivered" || !row.script) return null;
  const script = JSON.parse(row.script) as TransmissionScript;
  const audioUrl = row.hasAudio ? `/api/transmissions/${token}/audio` : null;
  return {
    kind: row.kind,
    /** TX-P-007: the archive's TX format, P for personal so it never collides. */
    serial: `TX-P-${String(row.id).padStart(3, "0")}`,
    title: script.title,
    script,
    audioUrl,
    deliveredAt: row.deliveredAt,
  };
}

/** The MP3 of a delivered transmission, or null. Served at /api/transmissions/:token/audio. */
export async function transmissionAudio(token: string): Promise<Buffer | null> {
  if (!TOKEN.test(token)) return null;
  const row = await tdb.getAudioByToken(token);
  if (!row || row.status !== "delivered" || !row.audioBase64) return null;
  return Buffer.from(row.audioBase64, "base64");
}
