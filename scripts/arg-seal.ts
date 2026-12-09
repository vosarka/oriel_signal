/**
 * Seal a new ARG transmission node. Prints an entry to paste into shared/arg/nodes.ts.
 *
 *   pnpm tsx scripts/arg-seal.ts --slug <slug> --title "<title>" \
 *     --register "I ORIGIN" --platform TikTok \
 *     --body-file ~/arg-drafts/<slug>.txt --next-clue "<clue text>"
 *
 * The answer is asked for at the prompt (not passed as a flag) so it stays out of
 * shell history. Keep the body draft OUTSIDE the repo: only ciphertext goes in.
 * Running it twice gives a different IV each time; either output works.
 */
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { hashAnswer, normalizeAnswer, sealNode, unsealNode } from "../shared/arg/answer";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const slug = arg("slug");
  const title = arg("title");
  const register = arg("register") ?? "";
  const platform = arg("platform") ?? "";
  const bodyFile = arg("body-file");
  const nextClue = arg("next-clue") ?? "";
  if (!slug || !title || !bodyFile) {
    console.error("Need --slug, --title and --body-file. See the header of this file.");
    process.exit(1);
  }
  if (!/^[a-z0-9-]+$/.test(slug)) {
    console.error("Slug: lowercase letters, digits and dashes only.");
    process.exit(1);
  }

  const rl = createInterface({ input: process.stdin, output: process.stderr });
  const answer = process.env.ARG_ANSWER ?? (await rl.question("Answer: "));
  rl.close();
  if (!normalizeAnswer(answer)) {
    console.error("Empty answer.");
    process.exit(1);
  }

  const body = readFileSync(bodyFile, "utf8").trim();
  const answerHash = await hashAnswer(slug, answer);
  const sealed = await sealNode(slug, answer, { body, nextClue });

  // Round-trip check before printing anything.
  const check = await unsealNode({ slug, answerHash, sealed }, answer);
  if (!check || check.body !== body) throw new Error("Seal round-trip failed");

  console.error(`Normalized answer: "${normalizeAnswer(answer)}" (players' input is normalized the same way)`);
  console.log(
    JSON.stringify({ slug, title, register, platform, answerHash, sealed, solved: false }, null, 2) + ","
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
