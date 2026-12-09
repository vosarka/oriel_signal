/**
 * Collective Clarity: 40% with nothing solved, 100% when every node is solved.
 * Derived only from the `solved` flags in `nodes.ts`, never from a made-up number.
 * The rule is public on /signal/log: each solved node adds 60% / total nodes.
 */

export const CLARITY_FLOOR = 40;
export const CLARITY_CEILING = 100;

export function collectiveClarity(solved: number, total: number): number {
  if (!Number.isFinite(total) || total <= 0) return CLARITY_FLOOR;
  const done = Math.min(Math.max(Math.floor(solved), 0), total);
  return Math.round(CLARITY_FLOOR + ((CLARITY_CEILING - CLARITY_FLOOR) * done) / total);
}

export function clarityFromNodes(nodes: ReadonlyArray<{ solved: boolean }>) {
  const solved = nodes.filter((n) => n.solved).length;
  return { solved, total: nodes.length, clarity: collectiveClarity(solved, nodes.length) };
}
