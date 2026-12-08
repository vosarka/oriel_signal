import { SEG, VRC_MANDALA, WHEEL_OFFSET } from "./codon-wheel";

/** The Home door: what can be read before any account exists. */

export const FACET_NAMES = [
  "Somatic",
  "Relational",
  "Cognitive",
  "Transpersonal",
] as const;

/** Design chart: the Sun stood exactly this many degrees of arc earlier. */
export const DESIGN_ARC = 88;

/** A Sun closer than this to a Codon edge is not settled without birthplace. */
export const EDGE_TOLERANCE = 0.6;

const mod = (a: number, n: number) => ((a % n) + n) % n;

// ponytail: low-precision solar longitude (Astronomical Almanac, ~0.01°).
// Enough for the Sun's Codon; every other body, and a Sun near an edge,
// needs the server's Swiss Ephemeris engine.
export function sunLongitude(utcMs: number): number {
  const n = utcMs / 864e5 + 2440587.5 - 2451545;
  const g = ((357.528 + 0.9856003 * n) * Math.PI) / 180;
  return mod(
    280.46 + 0.9856474 * n + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g),
    360
  );
}

export interface SunPlacement {
  codonId: number;
  facet: (typeof FACET_NAMES)[number];
  /** Degrees to the nearest Codon edge. */
  edge: number;
}

export function placeLongitude(longitude: number): SunPlacement {
  const position = mod(longitude - WHEEL_OFFSET, 360) / SEG;
  const slot = Math.floor(position);
  const within = position - slot;
  return {
    codonId: VRC_MANDALA[slot],
    facet: FACET_NAMES[Math.floor(within * 4)],
    edge: Math.min(within, 1 - within) * SEG,
  };
}

/** Conscious and Design Sun for a birth date; time is read as UTC, noon if absent. */
export function twoSuns(date: string, time?: string) {
  const utcMs = Date.parse(`${date}T${time || "12:00"}:00Z`);
  if (Number.isNaN(utcMs)) return null;
  const longitude = sunLongitude(utcMs);
  return {
    conscious: placeLongitude(longitude),
    design: placeLongitude(longitude - DESIGN_ARC),
  };
}

/** Same formula as server/rgp-coherence.ts and the Carrierlock page. */
export function carrierlockScore(
  mentalNoise: number,
  bodyTension: number,
  emotionalTide: number,
  breath: boolean
): number {
  return Math.max(
    0,
    Math.min(
      100,
      100 - 3 * (mentalNoise + bodyTension + emotionalTide) + (breath ? 10 : 0)
    )
  );
}

export function coherenceState(score: number) {
  return score < 40 ? "Entropy" : score < 80 ? "Flux" : "Resonance";
}
