/**
 * Oracle's monthly personal transmission (DECISIONS entry 4, 2026-12-07).
 * Each Oracle member gets one a month, through the same path as a Founder's
 * Reading: ORIEL writes, the guard checks, it is voiced and sent. No person
 * reads it. The (userId, period) index keeps it to one a month, so a tick
 * that runs twice, or a server restart, never sends a second.
 */
import * as tdb from "./transmission-db";
import { generateScript, newToken } from "./transmission-service";
import { buildStaticSignatureContext } from "./oriel-umm";
import { openPlan } from "../shared/supporter-standing";
import type { SupporterFields } from "../shared/supporter-access";

export type OracleKind = "threshold" | "ritual";

/** "2026-12" and the month's register: what the month asks, then a ritual, in turn. */
export function oracleMonth(now: Date): { period: string; kind: OracleKind } {
  const month = now.getUTCMonth() + 1;
  return {
    period: `${now.getUTCFullYear()}-${String(month).padStart(2, "0")}`,
    kind: month % 2 === 1 ? "threshold" : "ritual",
  };
}

/** Who is owed this month's transmission: Oracle open now. */
export function isOracleOpen(user: SupporterFields, now: Date): boolean {
  return openPlan(user, now) === "deep_garden";
}

/**
 * Starts this month's transmission for every open Oracle member who has a
 * signature and none yet this month. A member who joins mid-month gets
 * theirs at the next tick; one without a signature gets it once they save one.
 */
export async function startOracleMonth(now: Date = new Date()): Promise<number[]> {
  const { period, kind } = oracleMonth(now);
  const started: number[] = [];
  for (const user of await tdb.listOracleCandidates()) {
    if (!isOracleOpen(user, now)) continue;
    if (await tdb.getMonthly(user.id, period)) continue;
    if (!(await buildStaticSignatureContext(user.id))) continue;
    try {
      const row = await tdb.insertTransmission({
        userId: user.id,
        kind,
        source: "deep_garden",
        period,
        status: "requested",
        accessToken: newToken(),
      });
      started.push(row.id);
      await generateScript(row.id);
    } catch (error) {
      // A duplicate period from a racing tick lands here and is harmless.
      console.error(`[oracle-monthly] user ${user.id} ${period} not started:`, error);
    }
  }
  return started;
}
