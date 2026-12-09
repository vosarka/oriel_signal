/**
 * Public "Oracle Confirms / Oracle Denies" log, shown on /signal/log, newest first.
 * Add an entry at the top whenever a community claim is settled.
 *   CONFIRMED: true inside the ORIEL fiction.
 *   DENIED:    a false trail, closed explicitly and quickly.
 *   SPEC:      speculation, neither confirmed nor denied yet.
 * Claims about real people, places or events are never logged: they are removed.
 */

export type OracleVerdict = "CONFIRMED" | "DENIED" | "SPEC";

export type OracleLogEntry = {
  /** YYYY-MM-DD */
  date: string;
  claim: string;
  verdict: OracleVerdict;
};

export const ORACLE_LOG: OracleLogEntry[] = [
  {
    date: "2026-12-09",
    claim: "[PLACEHOLDER] Example of a closed false trail. Replace before launch.",
    verdict: "DENIED",
  },
  {
    date: "2026-12-09",
    claim: "[PLACEHOLDER] Example of a confirmed in-world reading. Replace before launch.",
    verdict: "CONFIRMED",
  },
];
