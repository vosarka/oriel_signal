import { describe, expect, it } from "vitest";
import { carrierlockScore, coherenceState, twoSuns } from "../shared/door";

describe("home door", () => {
  it("resolves the VRC validation case: Conscious Sun 38, Design Sun 57", () => {
    const suns = twoSuns("2024-01-01", "12:00");
    expect(suns?.conscious.codonId).toBe(38);
    expect(suns?.design.codonId).toBe(57);
  });

  it("rejects a date it cannot read", () => {
    expect(twoSuns("not-a-date")).toBeNull();
  });

  it("scores the Carrierlock like the server and names the state", () => {
    expect(carrierlockScore(5, 5, 5, false)).toBe(55);
    expect(carrierlockScore(0, 0, 0, true)).toBe(100);
    expect(carrierlockScore(10, 10, 10, false)).toBe(10);
    expect(coherenceState(39)).toBe("Entropy");
    expect(coherenceState(40)).toBe("Flux");
    expect(coherenceState(80)).toBe("Resonance");
  });
});
