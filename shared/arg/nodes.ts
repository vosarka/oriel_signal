import type { SealedPayload } from "./answer";

/**
 * Every ARG transmission node, served at /tx/<slug>.
 *
 * Game transmissions are their own stream, ΣX (next to TX, ΩX and LX), so they
 * never collide with the 80-transmission TX archive. Their slugs are ASCII
 * "sx-001", "sx-002" … and their public page is /sx/001 (also /tx/sx-001).
 *
 * To add one: run `pnpm tsx scripts/arg-seal.ts` (see its header) and paste the
 * printed entry below. Body and next clue are sealed with the answer; the
 * plaintext answer and body never go in this file.
 * When the community solves a node, set `solved: true`: Collective Clarity on
 * /signal/log follows from these flags alone.
 *
 * Hard limit: everything here stays inside the ORIEL/Vossari fiction. Nothing
 * about real people, places or events.
 */

export type ArgNode = {
  slug: string;
  title: string;
  /** Register / phase, e.g. "I ORIGIN" … "VIII OMEGA POINT" */
  register: string;
  /** Platform the clue for this node is dropped on */
  platform: string;
  answerHash: string;
  sealed: SealedPayload;
  solved: boolean;
};

// The two entries below are placeholders. Their answers are "placeholder one" and
// "placeholder two" (used in server/arg-core.test.ts). Remove them before launch.
export const ARG_NODES: ArgNode[] = [
  {
    slug: "placeholder-one",
    title: "[PLACEHOLDER] Transmission I",
    register: "I ORIGIN",
    platform: "TikTok",
    answerHash: "997ae9ac453eb444735304a94661098867392b802b32fe2a2af64d7cd5a26881",
    sealed: {
      iv: "hODdFekeVQnEXUZf",
      data: "GiiFra+DVCdy/8lFQxHzK5aIm4naVx2d3HwBjZkX7F0a1HbWh6gvj5jlU1/jimqgCuOFmtdcYYJrnQC5jYR6s4n6ySN/dL0y188LHOqXJeUkSW8BaiHDEshZ2Pu0vo2Iwvc+yQNJP9sdRMhleWoyTMtZGhMfQR90AQiSt6j+Q+EgvRlR0QzDjdNGw5jIVREaEaziX/4u/amiaLxDpylDKjYmU79UFGD1JvBSJs6nPY8ADf8HNP7pKO5VEDns92ImGOfpncIBgg==",
    },
    solved: false,
  },
  {
    slug: "placeholder-two",
    title: "[PLACEHOLDER] Transmission II",
    register: "II",
    platform: "Instagram",
    answerHash: "b6e2f8f39074794a9ffcaf394015e9804e3fad3975461b27faa5f99c5611805a",
    sealed: {
      iv: "JgBguuouZpOwmPRX",
      data: "k3VjNClOKHgeH+d7eALIcwuNGtOVTCJzsseeHtbj7w3hO6scQVULExDQHqaTn69LTnkHzFN5mIJCojKNXaLCsf+Zo4MyLKQoVzxAXhzR6lAdC6RFGXT9IHH7dDUQ2n5rIJjllUAq13DFcQB9RuWZna7beDsoaGfR+GEmk5wRDzbWRKj21JBe6yFAlZMrBiiw/RSuQPflbGQSlrBLCoTkNgsKntrApbL3ocPQsctQkzayIzzigHuqFrgHxyYPeoK2A6u05pw=",
    },
    solved: false,
  },
];

export function findArgNode(slug: string): ArgNode | undefined {
  return ARG_NODES.find((n) => n.slug === slug);
}

/** "sx-001" → "ΣX-001"; any other slug has no stream label. */
export function streamLabel(slug: string): string | null {
  const m = /^sx-(\d{3})$/.exec(slug);
  return m ? `ΣX-${m[1]}` : null;
}
