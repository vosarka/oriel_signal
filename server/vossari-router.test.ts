import { describe, it, expect, vi } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import { once } from "node:events";
import { registerBookDownloads } from "./vossari-router";

vi.mock("./_core/context", () => ({
  createContext: async ({ req }: { req: express.Request }) => ({
    user: req.headers.reader ? { id: Number(req.headers.reader) } : null,
  }),
}));
vi.mock("./vossari-paypal", () => ({ paypalReady: () => false }));
vi.mock("./vossari-storage", () => ({
  privateBooks: {
    read: async (id: number) => ({ data: { paid: id === 1 ? [{ slug: "journal" }] : [] } }),
    link: async () => "https://private.example.test/edition.zip",
  },
}));

describe("private download route", () => {
  it("only redirects the entitled reader to the purchased edition", async () => {
    const app = express();
    registerBookDownloads(app);
    const server = app.listen(0, "127.0.0.1");
    try {
      await once(server, "listening");
      const base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
      const get = (book: string, reader = "") => fetch(base + "/api/vossari/download/" + book,
        { headers: { reader }, redirect: "manual" });
      expect((await get("journal")).status).toBe(401);
      expect((await get("journal", "2")).status).toBe(403);
      expect((await get("cosmichronica", "1")).status).toBe(403);
      expect((await get("collection", "1")).status).toBe(404);
      const allowed = await get("journal", "1");
      expect(allowed.status).toBe(302);
      expect(allowed.headers.get("cache-control")).toContain("no-store");
      expect(allowed.headers.get("location")).toBe("https://private.example.test/edition.zip");
    } finally { server.close(); }
  });
});
