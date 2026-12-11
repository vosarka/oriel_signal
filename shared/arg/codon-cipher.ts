/**
 * Codon cipher: text ↔ the 64 Vossari codons.
 *
 * One codon carries 6 bits, exactly one Base64 character. The text is taken as
 * UTF-8, written in standard Base64 (A–Z a–z 0–9 + /, padding dropped), and each
 * character at alphabet index i becomes codon RC(i+1). So:
 *   A → RC01 AURORA, B → RC02 THE RECEIVER, … / → RC64 THE DOWNLOAD.
 *
 * Codon order is the canon id order (1–64) from server/data/vrc-codons.json,
 * NOT the hexagram binary: several codons share a binary in that file, so the
 * binary can't carry the value. Glyphs are the existing /symbols/RCnn.png assets.
 */

export const BASE64_ALPHABET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

export type CodonRef = { id: number; code: string; name: string };

export type CipherCodon = CodonRef & { base64: string; glyph: string };

function utf8ToBase64(text: string): string {
  let binary = "";
  for (const b of new TextEncoder().encode(text)) binary += String.fromCharCode(b);
  return btoa(binary).replace(/=+$/, "");
}

function base64ToUtf8(b64: string): string {
  const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

export function glyphPath(id: number): string {
  return `/symbols/RC${String(id).padStart(2, "0")}.png`;
}

/** Index the canon table by id and check it is a full, unique set of 64. */
export function codonTable(codons: ReadonlyArray<CodonRef>): CodonRef[] {
  const byId = [...codons].sort((a, b) => a.id - b.id);
  if (byId.length !== 64 || byId.some((c, i) => c.id !== i + 1)) {
    throw new Error("Codon table must hold ids 1–64 exactly once");
  }
  if (new Set(byId.map((c) => c.name)).size !== 64) {
    throw new Error("Codon names must be unique");
  }
  return byId.map(({ id, code, name }) => ({ id, code, name }));
}

function cipherCodon(table: CodonRef[], index: number): CipherCodon {
  const c = table[index];
  return { ...c, base64: BASE64_ALPHABET[index], glyph: glyphPath(c.id) };
}

export function encodeToCodons(table: CodonRef[], text: string): CipherCodon[] {
  return [...utf8ToBase64(text)].map((ch) => cipherCodon(table, BASE64_ALPHABET.indexOf(ch)));
}

/**
 * Decode a sequence of codon references. Each token may be a code ("RC07"),
 * an id ("7") or a name ("THE VECTOR", any case). Tokens are separated by
 * commas, newlines or " · "; codes and ids may also be separated by spaces.
 */
export function decodeFromCodons(table: CodonRef[], input: string | string[]): string {
  const tokens = Array.isArray(input) ? input : splitTokens(input);
  const b64 = tokens
    .map((t) => {
      const index = resolveToken(table, t);
      if (index < 0) throw new Error(`Unknown codon: "${t}"`);
      return BASE64_ALPHABET[index];
    })
    .join("");
  if (b64.length % 4 === 1) throw new Error("Sequence length is not valid Base64");
  return base64ToUtf8(b64);
}

function splitTokens(input: string): string[] {
  const parts = input.split(/\s*(?:,|\n|·)\s*/).map((s) => s.trim()).filter(Boolean);
  // A single line of codes/ids separated only by spaces.
  if (parts.length === 1 && /^(?:(?:RC)?\d{1,2})(?:\s+(?:RC)?\d{1,2})*$/i.test(parts[0])) {
    return parts[0].split(/\s+/);
  }
  return parts;
}

function resolveToken(table: CodonRef[], token: string): number {
  const t = token.trim();
  const code = /^RC(\d{1,2})$/i.exec(t);
  const num = code ? Number(code[1]) : /^\d{1,2}$/.test(t) ? Number(t) : NaN;
  if (num >= 1 && num <= 64) return num - 1;
  const upper = t.toUpperCase();
  return table.findIndex((c) => c.name.toUpperCase() === upper);
}

/**
 * Rosetta crib: a short word walked one Base64 character at a time, so players
 * can see the rule (codon number − 1 = position in the Base64 alphabet).
 */
export function rosetta(table: CodonRef[], word: string) {
  const base64 = utf8ToBase64(word);
  return {
    word,
    base64,
    steps: [...base64].map((ch) => {
      const index = BASE64_ALPHABET.indexOf(ch);
      return { char: ch, index, codon: cipherCodon(table, index) };
    }),
  };
}

/** The full 64-entry key: Base64 character ↔ codon. */
export function cipherKey(table: CodonRef[]): CipherCodon[] {
  return table.map((_, i) => cipherCodon(table, i));
}
