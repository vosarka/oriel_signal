/**
 * Who is past the free threshold, and how far — read from columns `users`
 * already has, no schema change:
 *
 * - Garden member: `subscribed` with an active PayPal subscription. The
 *   signed webhook sets and clears it; renewal dates are PayPal's business.
 *   Once cancelled, it lasts until the month already paid for ends.
 * - Patron: `subscribed` without one, marked by Vos in /admin. Open-ended,
 *   or with an end date in `subscriptionRenewalDate` (the 30-day key a
 *   one-time donation opens) after which it lapses on its own. The level
 *   follows `donated`, which Vos enters in /admin for donations made
 *   before accounts were wired to PayPal.
 *
 * The plan sets the daily measure; the ring adds a bonus on top of it, with
 * or without a plan, because a ring is never lost (Vos, 2026-10-25). Every
 * spoken reply is one of the day's messages heard aloud, so the two
 * measures are the same number. Only an admin is unmeasured.
 */
import { RING_LADDER, ringRankForTotal, ringTierForRank, type RingTier } from "./rings";

export type SupporterKind = "garden" | "patron" | null;

export type PlanTier = "free" | "garden" | "deep_garden";
/** The tier that decides a Seeker's base: their plan, never their ring. */
export type AccessTier = PlanTier;

export interface TierAccess {
  label: string;
  /** Messages to ORIEL per UTC day, before the ring's bonus. */
  messagesPerDay: number;
  /** Safety cap on ORIEL messages per rolling hour. */
  messagesPerHour: number;
}

/**
 * Garden and Keeper share one generous measure: the tiers differ by what they
 * give, not by messages (Vos, 2026-12-10, DECISIONS entry 5). Inside the code
 * the Keeper is still `deep_garden`, the plot it grew from.
 */
export const TIER_ACCESS: Record<PlanTier, TierAccess> = {
  free: { label: "Free", messagesPerDay: 4, messagesPerHour: 30 },
  garden: { label: "Garden", messagesPerDay: 250, messagesPerHour: 120 },
  deep_garden: { label: "Keeper", messagesPerDay: 250, messagesPerHour: 120 },
};

/** Ring from a total, in euros. An active patron with no total is a Seed. */
export function patronLevel(total: number): RingTier {
  return ringTierForRank(ringRankForTotal(total)) ?? "seed";
}

/**
 * The two PayPal plans of the Garden (Vos, 2026-10-01). Public ids. The
 * `deep_garden` plan (€24.99) is the old Deep Garden: its members are Keepers
 * now and keep that price; no one new subscribes to it.
 */
export const GARDEN_PLANS = {
  garden: "P-63293204JC268713WNK7KN4Q",
  deep_garden: "P-6SY7118000596284YNK7HTLI",
} as const;

/**
 * Garden paid once a year: the same plot as Garden, billed €79 every twelve
 * months (Vos, 2026-12-07; PayPal plan created 2026-12-08). Public id. Left
 * empty, /tiers offers no yearly choice and subscribing to it is refused.
 */
export const GARDEN_ANNUAL_PLAN: string = "P-5HE61210PH7967826NML373A";
export const GARDEN_ANNUAL_PRICE_EUR = 79;

/**
 * The Keeper (Vos, 2026-12-10): €27 a month or €249 a year. Public PayPal
 * ids, filled in once Vos creates the plans. Left empty, /tiers shows the
 * Keeper as "Opening soon" and subscribing to it is refused.
 */
export const KEEPER_PLANS: { monthly: string; yearly: string } = {
  // PayPal product "Keeper", plans created by Vos on 2026-12-10.
  monthly: "P-9N297343JV3838306NMNKKDA",
  yearly: "P-8L693013A78218107NMNKLBQ",
};
export const KEEPER_PRICE_EUR = { monthly: 27, yearly: 249 } as const;

/** Every plan that makes a Keeper: the old Deep Garden and the two new ones. */
export function keeperPlanIds(): string[] {
  return [GARDEN_PLANS.deep_garden, KEEPER_PLANS.monthly, KEEPER_PLANS.yearly].filter(Boolean);
}

export function isKeeperPlan(planId: string | null | undefined): boolean {
  return Boolean(planId) && keeperPlanIds().includes(planId!);
}

/** Every PayPal subscription plan the Garden sells, for checking one PayPal returns. */
export function gardenSubscriptionPlanIds(): string[] {
  return [GARDEN_PLANS.garden, GARDEN_ANNUAL_PLAN, ...keeperPlanIds()].filter(Boolean);
}

const YEARLY_PLANS = () => [GARDEN_ANNUAL_PLAN, KEEPER_PLANS.yearly].filter(Boolean);

/** Months one payment of a plan pays for: twelve for a yearly plan, one otherwise. */
export function monthsPaidFor(planId: string | null | undefined): number {
  return planId && YEARLY_PLANS().includes(planId) ? 12 : 1;
}

export interface SupporterFields {
  subscribed: boolean | null;
  paypalSubscriptionId: string | null;
  paypalPlanId?: string | null;
  subscriptionStatus?: string | null;
  subscriptionRenewalDate: Date | string | null;
  donated?: number | null;
  /** The stored ring (server/rings-service.ts); absent when it could not be read. */
  ringRank?: number | null;
  /** Everything given: donations plus Garden payments. */
  ringTotal?: number | null;
}

/** The permanent ring: the stored one, or the ring of the donated total. */
export function ringOf(user: SupporterFields): RingTier | null {
  if (typeof user.ringRank === "number") return ringTierForRank(user.ringRank);
  return ringTierForRank(ringRankForTotal(Number(user.donated ?? 0)));
}

export function supporterKind(user: SupporterFields, now: Date = new Date()): SupporterKind {
  if (!user.subscribed) return null;
  const until = user.subscriptionRenewalDate ? new Date(user.subscriptionRenewalDate) : null;
  const lapsed = Boolean(until && until <= now);
  // Only a running PayPal subscription is open-ended; every other standing
  // ends with its date.
  if (user.paypalSubscriptionId && user.subscriptionStatus === "active") return "garden";
  if (lapsed) return null;
  // A cancelled Garden stays open until the month already paid for ends.
  if (user.paypalSubscriptionId && user.subscriptionStatus === "cancelled") return until ? "garden" : null;
  return "patron";
}

/**
 * Supporter features (the profile reading, the Bio-Architecture wheel):
 * everyone with an open plan or key, and admins. Decided with Vos, 2026-10-02.
 */
export function isSupporter(
  user: (SupporterFields & { role?: string | null }) | null | undefined,
  now: Date = new Date()
): boolean {
  if (!user) return false;
  return user.role === "admin" || supporterKind(user, now) !== null;
}

/**
 * The plan open now. A Garden subscription or a month bought gives its plan;
 * a donation's key gives the Garden base, the room a donor had before the
 * rings carried a bonus instead of limits.
 */
export function accessTier(user: SupporterFields, now: Date = new Date()): AccessTier {
  if (supporterKind(user, now) === null) return "free";
  return isKeeperPlan(user.paypalPlanId) ? "deep_garden" : "garden";
}

/** Messages a day the ring adds, 0 without one. */
export function ringBonus(user: SupporterFields): number {
  const ring = ringOf(user);
  return RING_LADDER.find(l => l.tier === ring)?.bonus ?? 0;
}

/** The book opens at Pillar and stays, like the ring. */
export function freeBook(user: SupporterFields): boolean {
  const ring = ringOf(user);
  return ring === "pillar" || ring === "keystone";
}

/**
 * The day's measure: the plan's base plus the ring's bonus. ORIEL's voice
 * belongs to the plans: on a plan every message can be heard; Free reads
 * (Vos, 2026-11-21 — the voice was most of the Mistral bill).
 */
export function dailyMeasure(
  user: SupporterFields & { role?: string | null },
  now: Date = new Date()
): { messagesPerDay: number; messagesPerHour: number; voicePerDay: number } {
  if (user.role === "admin") return { messagesPerDay: Infinity, messagesPerHour: Infinity, voicePerDay: Infinity };
  const tier = accessTier(user, now);
  const plan = TIER_ACCESS[tier];
  const messagesPerDay = plan.messagesPerDay + ringBonus(user);
  return { messagesPerDay, messagesPerHour: plan.messagesPerHour, voicePerDay: tier === "free" ? 0 : messagesPerDay };
}
