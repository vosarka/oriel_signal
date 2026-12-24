import { randomUUID } from "node:crypto";
import { z } from "zod";
import { supporterKind, type SupporterFields } from "../shared/supporter-access";
import { captureBookOrder, createBookOrder } from "./vossari-paypal";

export const books = ["cosmichronica", "journal"] as const;
export const product = z.enum([...books, "collection"]);
type Product = z.infer<typeof product>;
type Book = typeof books[number];
type Reader = SupporterFields & { id: number };
const titles = {
  cosmichronica: "Cosmichronica",
  journal: "The Field Journal",
  collection: "Vossari Archive Collection",
};

function quote(slug: Product) {
  const end = process.env.VOSSARI_LAUNCH_END;
  const cutoff = end ? Date.parse(end) : 0;
  if (end && (!Number.isFinite(cutoff) || !/(Z|[+-]\d{2}:\d{2})$/.test(end))) return null;
  const period = Date.now() < cutoff ? "LAUNCH" : "PRICE";
  const value = process.env[`VOSSARI_${period}_${slug.toUpperCase()}_EUR`];
  if (!value || !/^(?:0|[1-9]\d{0,5})\.\d{2}$/.test(value) || Number(value) <= 0) return null;
  return value;
}

const order = z.object({
  slug: product, price: z.string(), orderId: z.string(),
  reference: z.string(), started: z.number(), capturing: z.boolean(),
});
export const recordSchema = z.object({
  pending: order.optional(),
  paid: z.array(order.extend({ captureId: z.string().min(1), paidAt: z.number() })),
});
export type RecordData = z.infer<typeof recordSchema>;
export interface LibraryStore {
  read(id: number): Promise<{ data: RecordData; version: string | null }>;
  write(id: number, version: string | null, data: RecordData): Promise<void>;
  ready(book: Book): Promise<boolean>;
  link(book: Book): Promise<string>;
}

function included(user: Reader, book: Book) {
  if (supporterKind(user) !== "garden" || !user.paypalPlanId) return false;
  const plans = process.env[`VOSSARI_PLANS_${book.toUpperCase()}`];
  return plans?.split(",").map(id => id.trim()).includes(user.paypalPlanId) ?? false;
}

function owns(data: RecordData, user: Reader, book: Book) {
  return data.paid.some(p => p.slug === book || p.slug === "collection") || included(user, book);
}

const members = (slug: Product) => slug === "collection" ? books : [slug];

export function library(store: LibraryStore, origin: string | null) {
  async function catalog(user: Reader | null) {
    const data: RecordData = user ? (await store.read(user.id)).data : { paid: [] };
    const resumeOrderId = data.pending?.capturing ? data.pending.orderId : null;
    const available = origin && !resumeOrderId
      ? await Promise.all(books.map(b => store.ready(b))) : [false, false];
    return {
      authenticated: !!user, resumeOrderId,
      products: product.options.map(slug => ({
        slug, price: origin ? quote(slug) : null,
        owned: !!user && members(slug).every(b => owns(data, user, b)),
        available: !!quote(slug) && members(slug).every(b => available[books.indexOf(b)]),
      })),
    };
  }

  async function start(user: Reader, slug: Product, displayedPrice?: string) {
    const price = quote(slug);
    if (!origin || !price || (displayedPrice !== undefined && price !== displayedPrice)) throw new Error("Checkout closed");
    const { data, version } = await store.read(user.id);
    if (data.pending?.capturing || members(slug).some(b => owns(data, user, b)))
      throw new Error("Check library first");
    if (data.pending && Date.now() - data.pending.started < 5000) throw new Error("Please wait");
    for (const book of members(slug)) if (!await store.ready(book)) throw new Error("Edition unavailable");
    const reference = randomUUID();
    const { orderId, approveUrl } = await createBookOrder({ title: titles[slug], price, origin, reference });
    // Only the latest uncharged order can be approved. A competing write fails closed.
    await store.write(user.id, version, { paid: data.paid, pending: {
      reference, orderId, slug, price, started: Date.now(), capturing: false,
    } });
    return { approveUrl };
  }

  async function capture(user: Reader, orderId: string) {
    const { data, version } = await store.read(user.id);
    if (data.paid.some(p => p.orderId === orderId)) return { ok: true };
    const pending = data.pending;
    if (!pending || pending.orderId !== orderId) throw new Error("Unknown order");
    const { captureId } = await captureBookOrder(pending, async () => {
      if (!origin || quote(pending.slug) !== pending.price) throw new Error("Checkout closed");
      for (const b of members(pending.slug)) {
        if (owns(data, user, b) || !await store.ready(b)) throw new Error("Check library first");
      }
      if (pending.capturing) return;
      // Reserve before payment. A lost response must be reconciled, never replaced.
      await store.write(user.id, version, { paid: data.paid, pending: { ...pending, capturing: true } });
    });
    const latest = await store.read(user.id);
    if (latest.data.paid.some(p => p.orderId === orderId)) return { ok: true };
    if (latest.data.pending?.reference !== pending.reference || !latest.data.pending.capturing)
      throw new Error("Order changed");
    await store.write(user.id, latest.version, { paid: [
      ...latest.data.paid, { ...pending, captureId, paidAt: Date.now() },
    ] });
    return { ok: true };
  }

  async function download(user: Reader, book: Book) {
    if (!owns((await store.read(user.id)).data, user, book)) return null;
    return store.link(book);
  }
  return { catalog, start, capture, download };
}
