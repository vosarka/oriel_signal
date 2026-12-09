/**
 * ARG answer checking. Runs the same in the browser and in Node (Web Crypto).
 *
 * - The plaintext answer never lives in the repo or the client bundle: a node
 *   stores only `answerHash` = SHA-256 of a versioned, slug-salted string.
 * - A node's body and next clue are sealed with AES-GCM under a key derived
 *   from the same answer, so the bundle holds ciphertext only. Without the
 *   right answer, reading the source shows nothing.
 *
 * New nodes are made with `scripts/arg-seal.ts`; never write hashes by hand.
 */

export const ARG_SCHEME = "oriel-arg-v1";

export type SealedPayload = {
  /** base64, 12-byte AES-GCM IV */
  iv: string;
  /** base64 ciphertext of the JSON-encoded `UnsealedNode` */
  data: string;
};

export type UnsealedNode = {
  body: string;
  nextClue: string;
};

const encoder = new TextEncoder();
const decoder = new TextDecoder();

/** Lowercase, trimmed, no whitespace anywhere, no diacritics (ă â î ș ț → a a i s t). */
export function normalizeAnswer(raw: string): string {
  return raw
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, "")
    .trim();
}

function toHex(bytes: ArrayBuffer): string {
  return Array.from(new Uint8Array(bytes))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

function fromBase64(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

async function sha256(text: string): Promise<ArrayBuffer> {
  return crypto.subtle.digest("SHA-256", encoder.encode(text));
}

/** Hex SHA-256 that a node stores as `answerHash`. */
export async function hashAnswer(slug: string, rawAnswer: string): Promise<string> {
  return toHex(await sha256(`${ARG_SCHEME}:hash:${slug}:${normalizeAnswer(rawAnswer)}`));
}

export async function verifyAnswer(
  node: { slug: string; answerHash: string },
  rawAnswer: string
): Promise<boolean> {
  if (!normalizeAnswer(rawAnswer)) return false;
  return (await hashAnswer(node.slug, rawAnswer)) === node.answerHash;
}

async function deriveKey(slug: string, rawAnswer: string): Promise<CryptoKey> {
  // A different domain string from the hash, so the stored hash is not the key.
  const material = await sha256(`${ARG_SCHEME}:key:${slug}:${normalizeAnswer(rawAnswer)}`);
  return crypto.subtle.importKey("raw", material, "AES-GCM", false, ["encrypt", "decrypt"]);
}

export async function sealNode(
  slug: string,
  rawAnswer: string,
  content: UnsealedNode
): Promise<SealedPayload> {
  const key = await deriveKey(slug, rawAnswer);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    encoder.encode(JSON.stringify(content))
  );
  return { iv: toBase64(iv), data: toBase64(new Uint8Array(cipher)) };
}

/** Returns the body and next clue, or null when the answer is wrong. */
export async function unsealNode(
  node: { slug: string; answerHash: string; sealed: SealedPayload },
  rawAnswer: string
): Promise<UnsealedNode | null> {
  if (!(await verifyAnswer(node, rawAnswer))) return null;
  try {
    const key = await deriveKey(node.slug, rawAnswer);
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: fromBase64(node.sealed.iv) },
      key,
      fromBase64(node.sealed.data)
    );
    const parsed = JSON.parse(decoder.decode(plain)) as UnsealedNode;
    return { body: String(parsed.body ?? ""), nextClue: String(parsed.nextClue ?? "") };
  } catch {
    return null;
  }
}
