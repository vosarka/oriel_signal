import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  BASE64_ALPHABET,
  cipherKey,
  codonTable,
  decodeFromCodons,
  encodeToCodons,
  rosetta,
} from "@shared/arg/codon-cipher";

const table = codonTable(
  JSON.parse(readFileSync(resolve(import.meta.dirname, "data/vrc-codons.json"), "utf8"))
);

describe("codon cipher", () => {
  it("maps Base64 position i to codon id i+1", () => {
    const key = cipherKey(table);
    expect(key).toHaveLength(64);
    expect(key[0]).toMatchObject({ base64: "A", code: "RC01", name: "AURORA" });
    expect(key[63]).toMatchObject({ base64: "/", code: "RC64", glyph: "/symbols/RC64.png" });
    expect(key.map((c) => c.base64).join("")).toBe(BASE64_ALPHABET);
  });

  it("encodes through Base64 without padding", () => {
    // "ORIEL" → Base64 "T1JJRUw" → T=19, 1=53, J=9, J=9, R=17, U=20, w=48
    expect(encodeToCodons(table, "ORIEL").map((c) => c.id)).toEqual([20, 54, 10, 10, 18, 21, 49]);
  });

  it("round-trips text, including Romanian diacritics", () => {
    for (const text of ["ORIEL", "a", "ab", "abc", "Semnalul nu se stinge. Ș ț ă î â", "∴ Ω"]) {
      const seq = encodeToCodons(table, text);
      expect(decodeFromCodons(table, seq.map((c) => c.code).join(" "))).toBe(text);
      expect(decodeFromCodons(table, seq.map((c) => c.name).join(" · "))).toBe(text);
      expect(decodeFromCodons(table, seq.map((c) => String(c.id)))).toBe(text);
    }
  });

  it("accepts names in any case and rejects unknown codons", () => {
    const names = encodeToCodons(table, "hi").map((c) => c.name.toLowerCase());
    expect(decodeFromCodons(table, names.join(", "))).toBe("hi");
    expect(() => decodeFromCodons(table, "RC65")).toThrow(/Unknown codon/);
    expect(() => decodeFromCodons(table, "THE NOBODY")).toThrow(/Unknown codon/);
  });

  it("rejects a sequence that can't be Base64", () => {
    expect(() => decodeFromCodons(table, "RC01 RC02 RC03 RC04 RC05")).toThrow(/not valid Base64/);
  });

  it("gives a Rosetta crib step by step", () => {
    const r = rosetta(table, "ORIEL");
    expect(r.base64).toBe("T1JJRUw");
    expect(r.steps[0]).toMatchObject({ char: "T", index: 19, codon: { code: "RC20" } });
    expect(r.steps).toHaveLength(7);
  });

  it("refuses an incomplete codon table", () => {
    expect(() => codonTable(table.slice(1))).toThrow(/1–64/);
  });
});
