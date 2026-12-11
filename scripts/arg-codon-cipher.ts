/**
 * Codon cipher CLI for the ORIEL ARG (rules in shared/arg/codon-cipher.ts).
 *
 *   pnpm tsx scripts/arg-codon-cipher.ts encode "text"            # codes: RC20 RC54 …
 *   pnpm tsx scripts/arg-codon-cipher.ts encode "text" --names    # THE PRESENCE · …
 *   pnpm tsx scripts/arg-codon-cipher.ts encode "text" --html out.html
 *        (glyph sequence page using /symbols/RCnn.png; open it from the repo
 *         root with the dev server running, or screenshot it for a drop)
 *   pnpm tsx scripts/arg-codon-cipher.ts decode "RC20 RC54 RC10"
 *   pnpm tsx scripts/arg-codon-cipher.ts decode "THE PRESENCE · THE ASPIRANT"
 *   pnpm tsx scripts/arg-codon-cipher.ts rosetta "word"           # letter-by-letter crib
 *   pnpm tsx scripts/arg-codon-cipher.ts key                      # all 64 pairs
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  cipherKey,
  codonTable,
  decodeFromCodons,
  encodeToCodons,
  rosetta,
  type CipherCodon,
} from "../shared/arg/codon-cipher";

const root = resolve(import.meta.dirname, "..");
const table = codonTable(
  JSON.parse(readFileSync(resolve(root, "server/data/vrc-codons.json"), "utf8"))
);

function flag(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function glyphHtml(title: string, seq: CipherCodon[], origin: string): string {
  const cells = seq
    .map(
      (c) =>
        `<figure><img src="${origin}${c.glyph}" alt="${c.code}"><figcaption>${c.code}</figcaption></figure>`
    )
    .join("\n");
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${title}</title>
<style>body{background:#050505;color:#d8b56d;font-family:"JetBrains Mono",monospace;margin:2rem}
main{display:flex;flex-wrap:wrap;gap:1.2rem}figure{margin:0;text-align:center}
img{width:96px;height:96px}figcaption{font-size:.7rem;letter-spacing:.15em;opacity:.7;margin-top:.3rem}</style>
</head><body><main>${cells}</main></body></html>\n`;
}

const [cmd, text] = process.argv.slice(2);

switch (cmd) {
  case "encode": {
    if (!text) throw new Error("encode needs text");
    const seq = encodeToCodons(table, text);
    const html = flag("html");
    if (html) {
      const origin = flag("origin") ?? "http://localhost:3000";
      writeFileSync(html, glyphHtml("codon sequence", seq, origin));
      console.error(`Wrote ${seq.length} glyphs to ${html} (images from ${origin})`);
    }
    console.log(
      process.argv.includes("--names")
        ? seq.map((c) => c.name).join(" · ")
        : seq.map((c) => c.code).join(" ")
    );
    break;
  }
  case "decode":
    if (!text) throw new Error("decode needs a codon sequence");
    console.log(decodeFromCodons(table, text));
    break;
  case "rosetta": {
    if (!text) throw new Error("rosetta needs a word");
    const r = rosetta(table, text);
    console.log(`${r.word}  →  Base64 ${r.base64}`);
    for (const s of r.steps) {
      console.log(`  ${s.char}  = position ${String(s.index).padStart(2)}  →  ${s.codon.code}  ${s.codon.name}`);
    }
    break;
  }
  case "key":
    for (const c of cipherKey(table)) console.log(`${c.base64}  ${c.code}  ${c.name}`);
    break;
  default:
    console.error("Usage: encode | decode | rosetta | key  (see the header of this file)");
    process.exit(1);
}
