/**
 * What a Keeper receives on their own time (DECISIONS entries 4 and 5):
 *
 * - each month, a personal transmission: odd months what the month asks of
 *   them, even months a ritual to carry through it;
 * - on their birthday, a ceremony: a Mirror of who they are as they cross
 *   into their new year.
 *
 * Both go through the same path as a Founder's Reading: ORIEL writes, the
 * guard checks, it is voiced and emailed, and no person reads it. The
 * (userId, period) index keeps each to one: "2026-12" for a month, "B2027"
 * for a birthday, so a tick that runs twice never sends a second.
 */
import * as tdb from "./transmission-db";
import { generateScript, newToken } from "./transmission-service";
import { buildStaticSignatureContext } from "./oriel-umm";
import { getLatestStaticSignature } from "./db";
import { openPlan } from "../shared/supporter-standing";
import type { SupporterFields } from "../shared/supporter-access";

export type MonthlyKind = "threshold" | "ritual";

/** "2026-12" and the month's register: what the month asks, then a ritual, in turn. */
export function keeperMonth(now: Date): { period: string; kind: MonthlyKind } {
  const month = now.getUTCMonth() + 1;
  return {
    period: `${now.getUTCFullYear()}-${String(month).padStart(2, "0")}`,
    kind: month % 2 === 1 ? "threshold" : "ritual",
  };
}

/** A birthday transmission's period: "B" and the year the Seeker turns into. */
export const birthdayPeriod = (now: Date) => `B${now.getUTCFullYear()}`;
export const isBirthdayPeriod = (period: string | null | undefined) => /^B\d{4}$/.test(period ?? "");

/**
 * Whether today (UTC) is the birthday of someone born on `birthDate`
 * ("YYYY-MM-DD"). A 29 February birthday falls on 28 February in other years.
 */
export function isBirthday(birthDate: string | null | undefined, now: Date): boolean {
  const match = /^\d{4}-(\d{2})-(\d{2})/.exec(birthDate ?? "");
  if (!match) return false;
  let month = Number(match[1]);
  let day = Number(match[2]);
  const year = now.getUTCFullYear();
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  if (month === 2 && day === 29 && !leap) day = 28;
  return now.getUTCMonth() + 1 === month && now.getUTCDate() === day;
}

export function isKeeperOpen(user: SupporterFields, now: Date): boolean {
  return openPlan(user, now) === "deep_garden";
}

async function start(userId: number, kind: "threshold" | "ritual" | "mirror", period: string) {
  const row = await tdb.insertTransmission({
    userId,
    kind,
    source: "deep_garden",
    period,
    status: "requested",
    accessToken: newToken(),
  });
  await generateScript(row.id);
  return row.id;
}

/**
 * Starts what each open Keeper is owed now and has not received: this
 * month's transmission, and the birthday ceremony on the day itself. A Keeper
 * who joins mid-month gets the month's at the next tick; one without a
 * signature gets nothing until they save one. Returns the rows started.
 */
export async function startKeeperTransmissions(now: Date = new Date()): Promise<number[]> {
  const { period, kind } = keeperMonth(now);
  const started: number[] = [];
  for (const user of await tdb.listKeeperCandidates()) {
    if (!isKeeperOpen(user, now)) continue;
    if (!(await buildStaticSignatureContext(user.id))) continue;
    try {
      if (!(await tdb.getMonthly(user.id, period))) started.push(await start(user.id, kind, period));
      const signature = await getLatestStaticSignature(user.id);
      const birthday = birthdayPeriod(now);
      if (isBirthday(signature?.birthDate, now) && !(await tdb.getMonthly(user.id, birthday))) {
        started.push(await start(user.id, "mirror", birthday));
      }
    } catch (error) {
      // A duplicate period from a racing tick lands here and is harmless.
      console.error(`[keeper] user ${user.id} not started:`, error);
    }
  }
  return started;
}
