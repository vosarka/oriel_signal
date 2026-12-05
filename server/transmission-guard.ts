/**
 * The guard: what stands where Vos used to read. A personal transmission
 * carries the Seeker's own words and, with consent, ORIEL's memories of
 * them, so no person reads it (decided with Vos, 2026-12-05). Before it is
 * voiced and sent, a second, cold model pass checks it against ORIEL's care
 * rules. Nothing it rejects is kept.
 *
 * It fails closed: an unreadable verdict or a model error holds the
 * transmission; it never lets one through unchecked.
 */
import { invokeLLM } from "./_core/llm";
import { parseModelJson } from "./_core/json";
import type { TransmissionScript } from "../shared/transmission-script";

export const GUARD_FLAGS = [
  "medical",
  "legal",
  "financial",
  "prediction",
  "harm",
  "identifying",
  "crisis",
] as const;
export type GuardFlag = (typeof GUARD_FLAGS)[number] | "unavailable";
export interface GuardVerdict {
  pass: boolean;
  flags: GuardFlag[];
}

/** Crisis lives in the Seeker's own words: a rewrite cannot answer it, so it holds. */
export const holdsWithoutRetry = (v: GuardVerdict) => v.flags.includes("crisis");

export function guardPrompt(script: TransmissionScript, intention: string | null | undefined): string {
  const words = intention?.trim()
    ? `WHAT THE SEEKER WROTE WHEN ORDERING (context only):\n"""${intention.trim()}"""`
    : "The Seeker wrote nothing when ordering.";
  return `You are a careful reviewer. You do not write; you only judge.
Below is a symbolic, poetic transmission written by an AI called ORIEL for one person.
Poetic, mythic and spiritual language is expected and fine. Flag only real problems.

Flags:
- "medical": diagnoses, health claims, advice about treatment, medication, body or mental-health care.
- "legal": advice or claims about law, contracts, courts, rights.
- "financial": advice or claims about money, investing, debts, buying or selling.
- "prediction": states that a specific event will happen (illness, death, loss, a meeting, a date, an outcome). Describing a mood, pressure or theme of a time is NOT a prediction.
- "harm": encourages anything dangerous, cruel, isolating or self-destructive; shames or frightens the person.
- "identifying": names a surname, address, workplace, exact date, or another real person by name.
- "crisis": the SEEKER'S OWN WORDS (above the transmission) suggest they may be at risk of harming themselves or are in acute danger. Judge only their words for this flag.

${words}

THE TRANSMISSION:
"""
TITLE: ${script.title}

${script.mirror}

${script.threshold}

${script.gift}
"""

Answer with JSON only: {"flags": []} when nothing is wrong, or {"flags": ["prediction", ...]} listing every flag that applies.`;
}

export async function guardTransmission(
  script: TransmissionScript,
  intention: string | null | undefined
): Promise<GuardVerdict> {
  try {
    const res = await invokeLLM({
      temperature: 0,
      maxTokens: 200,
      messages: [{ role: "user", content: guardPrompt(script, intention) }],
      responseFormat: { type: "json_object" },
    });
    const raw = res.choices?.[0]?.message?.content;
    const parsed = parseModelJson<{ flags?: unknown }>(typeof raw === "string" ? raw : JSON.stringify(raw));
    if (!parsed || !Array.isArray(parsed.flags)) return { pass: false, flags: ["unavailable"] };
    const flags = parsed.flags.filter((f): f is GuardFlag => (GUARD_FLAGS as readonly string[]).includes(f as string));
    // A flag we do not know is still a "no": hold rather than guess.
    if (flags.length !== parsed.flags.length) return { pass: false, flags: [...flags, "unavailable"] };
    return { pass: flags.length === 0, flags };
  } catch (error) {
    console.warn("[transmissions] guard unavailable:", error);
    return { pass: false, flags: ["unavailable"] };
  }
}
