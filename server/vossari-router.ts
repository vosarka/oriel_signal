import type { Express } from "express";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { createContext } from "./_core/context";
import { ENV } from "./_core/env";
import { protectedProcedure, publicProcedure, router } from "./_core/trpc";
import { books, library, product } from "./vossari";
import { paypalReady } from "./vossari-paypal";
import { privateBooks, storageConfigured } from "./vossari-storage";

function checkoutOrigin() {
  if (!paypalReady() || process.env.VOSSARI_CHECKOUT !== ENV.paypalEnvironment) return null;
  if (ENV.paypalEnvironment === "live") {
    return storageConfigured && ENV.paypalApiBaseUrl === "https://api-m.paypal.com" &&
      ENV.appBaseUrl === "https://orielsignal.space" ? ENV.appBaseUrl : null;
  }
  if (ENV.paypalEnvironment !== "sandbox") return null;
  try {
    const url = new URL(ENV.appBaseUrl);
    const local = url.protocol === "http:"
      && ["localhost", "127.0.0.1"].includes(url.hostname);
    if (url.username || url.password || (!local && url.protocol !== "https:")) return null;
    return url.origin;
  } catch { return null; }
}

const archive = library(privateBooks, checkoutOrigin());

async function protect<T>(work: () => Promise<T>) {
  try { return await work(); }
  catch {
    // Keep provider errors, signed URLs and purchase metadata off the wire.
    throw new TRPCError({ code: "BAD_REQUEST", message: "Check your library and try again." });
  }
}

export const vossariRouter = router({
  catalog: publicProcedure.query(({ ctx }) => {
    ctx.res.setHeader("Cache-Control", "private, no-store");
    return protect(() => archive.catalog(ctx.user));
  }),
  order: protectedProcedure.input(z.object({ slug: product, displayedPrice: z.string().max(9) }).strict())
    .mutation(({ ctx, input }) => protect(() => archive.start(ctx.user, input.slug, input.displayedPrice))),
  capture: protectedProcedure.input(z.object({ orderId: z.string().regex(/^[A-Z0-9]{1,36}$/) }).strict())
    .mutation(({ ctx, input }) => protect(() => archive.capture(ctx.user, input.orderId))),
});

export function registerBookDownloads(app: Express) {
  app.get("/api/vossari/download/:book", async (req, res) => {
    res.set({ "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" });
    try {
      const parsed = z.enum(books).safeParse(req.params.book);
      if (!parsed.success) return void res.sendStatus(404);
      const { user } = await createContext({ req, res });
      if (!user) return void res.sendStatus(401);
      const link = await archive.download(user, parsed.data);
      if (!link) return void res.sendStatus(403);
      res.redirect(302, link);
    } catch { res.sendStatus(503); }
  });
}
