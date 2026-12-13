import { describe, expect, it } from "vitest";
import {
  hashAnswer,
  normalizeAnswer,
  sealNode,
  unsealNode,
  verifyAnswer,
} from "@shared/arg/answer";
import { CLARITY_FLOOR, clarityFromNodes, collectiveClarity } from "@shared/arg/clarity";
import { ARG_NODES, findArgNode, streamLabel } from "@shared/arg/nodes";
import { ORACLE_LOG } from "@shared/arg/oracle-log";

describe("ARG answer normalization", () => {
  it("lowercases, trims, drops all spaces and diacritics", () => {
    expect(normalizeAnswer("  Ăîâ Șț  Vossari ")).toBe("aiastvossari");
    expect(normalizeAnswer("ş ţ")).toBe("st"); // legacy cedilla forms
    expect(normalizeAnswer("Great\tTranslation\n")).toBe("greattranslation");
  });
});

describe("ARG hash check", () => {
  const one = findArgNode("placeholder-one")!;

  it("accepts the correct answer in any casing, spacing or diacritics", async () => {
    expect(await verifyAnswer(one, "placeholder one")).toBe(true);
    expect(await verifyAnswer(one, "  PLACEHOLDER   ONE ")).toBe(true);
    expect(await verifyAnswer(one, "pläcehölder one")).toBe(true);
  });

  it("rejects wrong and empty answers", async () => {
    expect(await verifyAnswer(one, "placeholder two")).toBe(false);
    expect(await verifyAnswer(one, "placeholder")).toBe(false);
    expect(await verifyAnswer(one, "   ")).toBe(false);
  });

  it("salts by slug, so the same answer hashes differently per node", async () => {
    expect(await hashAnswer("a", "signal")).not.toBe(await hashAnswer("b", "signal"));
  });

  it("unseals the body only with the right answer", async () => {
    const open = await unsealNode(one, "Placeholder One");
    expect(open?.body).toContain("PLACEHOLDER BODY");
    expect(open?.nextClue).toContain("PLACEHOLDER");
    expect(await unsealNode(one, "wrong")).toBeNull();
  });

  it("round-trips a freshly sealed node", async () => {
    const sealed = await sealNode("t", "Ăla bala", { body: "b", nextClue: "c" });
    const node = { slug: "t", answerHash: await hashAnswer("t", "ala bala"), sealed };
    expect(await unsealNode(node, "alabala")).toEqual({ body: "b", nextClue: "c" });
  });

  it("keeps no plaintext body in the node config", () => {
    expect(JSON.stringify(ARG_NODES)).not.toContain("PLACEHOLDER BODY");
  });

  it("has unique, url-safe slugs", () => {
    const slugs = ARG_NODES.map((n) => n.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const s of slugs) expect(s).toMatch(/^[a-z0-9-]+$/);
  });
});

describe("Collective Clarity", () => {
  it("runs from 40 at nothing solved to 100 at everything solved", () => {
    expect(collectiveClarity(0, 8)).toBe(40);
    expect(collectiveClarity(4, 8)).toBe(70);
    expect(collectiveClarity(6, 8)).toBe(85);
    expect(collectiveClarity(8, 8)).toBe(100);
  });

  it("clamps bad input instead of inventing numbers", () => {
    expect(collectiveClarity(12, 8)).toBe(100);
    expect(collectiveClarity(-3, 8)).toBe(40);
    expect(collectiveClarity(0, 0)).toBe(CLARITY_FLOOR);
  });

  it("is derived from the solved flags", () => {
    expect(clarityFromNodes([{ solved: true }, { solved: false }, { solved: false }])).toEqual({
      solved: 1,
      total: 3,
      clarity: 60,
    });
    const live = clarityFromNodes(ARG_NODES);
    expect(live.total).toBe(ARG_NODES.length);
    expect(live.solved).toBe(ARG_NODES.filter((n) => n.solved).length);
  });
});

describe("Oracle log", () => {
  it("only uses the three verdicts and ISO dates", () => {
    for (const e of ORACLE_LOG) {
      expect(["CONFIRMED", "DENIED", "SPEC"]).toContain(e.verdict);
      expect(e.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });
});

describe("ΣX stream label", () => {
  it("labels game slugs and leaves everything else alone", () => {
    expect(streamLabel("sx-001")).toBe("ΣX-001");
    expect(streamLabel("sx-042")).toBe("ΣX-042");
    expect(streamLabel("placeholder-one")).toBeNull();
    expect(streamLabel("sx-1")).toBeNull();
    expect(streamLabel("tx-005")).toBeNull();
  });
});
