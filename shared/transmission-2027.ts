/**
 * Transmission 2027: a personal reading of the year, bought once.
 * Decided with Vos, 2026-12-04 (docs/DECISIONS.md, entry 1).
 *
 * The price is decided on the server from the Seeker's open Garden plan and
 * fixed on the order row; the client only displays what the server says.
 */
export const TRANSMISSION_2027 = {
  title: "Transmission 2027",
  year: 2027,
  /** The row's period: with the unique (userId, period) index, one per Seeker. */
  period: "2027",
  priceEur: 29,
  /** For a Seeker with Garden, Deep Garden or a supporter key open at the order. */
  gardenPriceEur: 19,
  /** 31 January 2027, 23:59:59 in Bucharest (UTC+2 in winter). */
  salesEnd: new Date("2027-01-31T21:59:59.000Z"),
} as const;

export function transmission2027Price(gardenOpen: boolean): number {
  return gardenOpen ? TRANSMISSION_2027.gardenPriceEur : TRANSMISSION_2027.priceEur;
}

export function transmission2027Open(now: Date = new Date()): boolean {
  return now.getTime() <= TRANSMISSION_2027.salesEnd.getTime();
}
