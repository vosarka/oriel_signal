/**
 * THE YEAR'S SKY, read from the ephemeris, never invented.
 *
 * Transmission 2027 reads a Seeker's year from two real things only:
 *  - where the slow bodies (Jupiter to Pluto, and the Nodes) stand through
 *    the year, from Swiss Ephemeris, mapped through the Mandala to Codons;
 *  - which of those Codons meet the Seeker's own Static Signature.
 *
 * A meeting counts in exactly two ways, the transit method of the gate
 * systems the VRC shares its structure with (docs/DECISIONS.md, entry 1):
 *  - "carried": a slow body moves over a Codon the Seeker already carries;
 *  - "completes": a slow body stands in the Codon at the other end of a
 *    canonical Resonance Link whose first Codon the Seeker carries alone,
 *    so for that stretch the link is whole.
 * Codon words come only from server/data/vrc-codons.json, links only from
 * server/data/vrc-engine-constants.json.
 */
import { bodyLongitudeAtUtc, PLANETS } from "./ephemeris-service";
import { longitudeToCodonFacet } from "./vrc-mandala";
import { getCodonEntry } from "./vrc-codon-library";
import { getVrcChannels } from "./vrc-engine-constants";

/** The slow bodies: each stays long enough in a Codon to shape a season. */
export const YEAR_BODIES = [
  { name: "Jupiter", id: PLANETS.JUPITER },
  { name: "Saturn", id: PLANETS.SATURN },
  { name: "Uranus", id: PLANETS.URANUS },
  { name: "Neptune", id: PLANETS.NEPTUNE },
  { name: "Pluto", id: PLANETS.PLUTO },
  { name: "North Node", id: PLANETS.NORTH_NODE },
] as const;

/** Spoken as a part of the year, never a date: ORIEL's accuracy rule forbids dates. */
export type YearPart = "opening" | "middle" | "closing";
const PART_WORDS: Record<YearPart, string> = {
  opening: "the opening months",
  middle: "the middle of the year",
  closing: "the closing months",
};
const partOf = (month: number): YearPart => (month < 4 ? "opening" : month < 8 ? "middle" : "closing");

/** One slow body in one Codon during the year (a retrograde return joins the same entry). */
export interface YearSpan {
  body: string;
  codon: number;
  parts: YearPart[];
  /** First and last day seen, UTC, for tests and the admin; never given to the model. */
  first: string;
  last: string;
}

export type LongitudeAt = (bodyId: number, instant: Date) => Promise<number>;

/** Every slow body, every day of the year at 12:00 UTC, grouped by Codon. */
export async function computeYearSpans(
  year: number,
  longitudeAt: LongitudeAt = bodyLongitudeAtUtc
): Promise<YearSpan[]> {
  const spans = new Map<string, YearSpan>();
  const add = (body: string, longitude: number, day: Date) => {
    const { codon } = longitudeToCodonFacet(longitude);
    const key = `${body}:${codon}`;
    const iso = day.toISOString().slice(0, 10);
    const part = partOf(day.getUTCMonth());
    const span = spans.get(key);
    if (!span) {
      spans.set(key, { body, codon, parts: [part], first: iso, last: iso });
      return;
    }
    span.last = iso;
    if (!span.parts.includes(part)) span.parts.push(part);
  };

  for (let day = new Date(Date.UTC(year, 0, 1, 12)); day.getUTCFullYear() === year; day = new Date(day.getTime() + 86_400_000)) {
    for (const body of YEAR_BODIES) {
      const longitude = await longitudeAt(body.id, day);
      add(body.name, longitude, day);
      if (body.id === PLANETS.NORTH_NODE) add("South Node", (longitude + 180) % 360, day);
    }
  }
  return [...spans.values()];
}

const cache = new Map<number, Promise<YearSpan[]>>();

/** The same sky for every Seeker: computed once per process. */
export function yearSpans(year: number): Promise<YearSpan[]> {
  let spans = cache.get(year);
  if (!spans) {
    spans = computeYearSpans(year).catch(error => {
      cache.delete(year);
      throw error;
    });
    cache.set(year, spans);
  }
  return spans;
}

/** What a stored signature activation may look like; only the Codon matters here. */
export interface SignatureActivation {
  codonId?: number | null;
  codon?: number | null;
  planet?: string | null;
  layer?: string | null;
}

export interface YearMeeting {
  kind: "carried" | "completes";
  body: string;
  /** The Codon the body stands in. */
  codon: number;
  parts: YearPart[];
  /** "completes": the canonical link, and the Seeker's Codon at its other end. */
  link?: { name: string; seekerCodon: number };
  /** "carried": where the Seeker carries it, e.g. "Conscious Sun". */
  where?: string;
}

const codonOf = (a: SignatureActivation) => Number(a.codonId ?? a.codon);

export function yearMeetings(
  spans: YearSpan[],
  activations: SignatureActivation[] | null | undefined,
  channels = getVrcChannels()
): YearMeeting[] {
  const carried = new Map<number, string[]>();
  for (const a of activations ?? []) {
    const codon = codonOf(a);
    if (!Number.isInteger(codon) || codon < 1 || codon > 64) continue;
    const where = [a.layer ? a.layer[0].toUpperCase() + a.layer.slice(1) : "", a.planet ?? ""].join(" ").trim();
    carried.set(codon, [...(carried.get(codon) ?? []), ...(where ? [where] : [])]);
  }

  const meetings: YearMeeting[] = [];
  for (const span of spans) {
    if (carried.has(span.codon)) {
      meetings.push({
        kind: "carried",
        body: span.body,
        codon: span.codon,
        parts: span.parts,
        where: carried.get(span.codon)!.join(", ") || undefined,
      });
      continue; // a Codon already carried completes nothing new
    }
    for (const channel of channels) {
      const other =
        channel.gate_a === span.codon ? channel.gate_b : channel.gate_b === span.codon ? channel.gate_a : null;
      if (other !== null && carried.has(other)) {
        meetings.push({
          kind: "completes",
          body: span.body,
          codon: span.codon,
          parts: span.parts,
          link: { name: channel.name, seekerCodon: other },
        });
      }
    }
  }
  return meetings;
}

function codonWords(codon: number): string {
  const entry = getCodonEntry(codon);
  if (!entry) throw new Error(`Codon library has no entry for ${codon}`);
  return `${entry.name} (${entry.traditional_name}) · Shadow ${entry.frequency.shadow} · Gift ${entry.frequency.gift}`;
}

const partsWords = (parts: YearPart[]) =>
  (["opening", "middle", "closing"] as const).filter(p => parts.includes(p)).map(p => PART_WORDS[p]).join(", ");

/** The year as plain lines for the prompt: the shared sky, then where it meets this Seeker. */
export function yearPromptLines(year: number, spans: YearSpan[], meetings: YearMeeting[]): string {
  const sky = spans.map(s => `  · ${s.body} in ${codonWords(s.codon)} — ${partsWords(s.parts)}`);
  const personal = meetings.map(m =>
    m.kind === "carried"
      ? `  · ${m.body} moves over ${codonWords(m.codon)}, a Codon they carry${m.where ? ` (${m.where})` : ""} — ${partsWords(m.parts)}`
      : `  · ${m.body} in ${codonWords(m.codon)} makes the link "${m.link!.name}" whole with their own ${codonWords(m.link!.seekerCodon)} — ${partsWords(m.parts)}`
  );
  return `THE SKY OF THE YEAR, ${year} (real positions of the slow bodies, the same for everyone):
${sky.join("\n")}

WHERE THE YEAR MEETS THEIR BLUEPRINT (exact Codon matches only; nothing else is personal):
${personal.length ? personal.join("\n") : "  · No slow body meets a Codon they carry this year. Read the year as climate around them, not a crossing through them, and say so plainly."}`;
}
