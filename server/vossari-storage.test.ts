import { afterEach, expect, it, vi } from "vitest";

const { send, sign } = vi.hoisted(() => ({ send: vi.fn(), sign: vi.fn() }));
vi.mock("./_core/env", () => ({
  ENV: { s3AccessKeyId: "test", s3SecretAccessKey: "test", paypalEnvironment: "sandbox", s3Bucket: "public" },
}));
vi.mock("./vossari-paypal", () => ({}));
vi.mock("@aws-sdk/client-s3", () => {
  class Command { constructor(public input: unknown) {} }
  return {
    S3Client: class { send = send; },
    HeadObjectCommand: Command, GetObjectCommand: Command, PutObjectCommand: Command,
  };
});
vi.mock("@aws-sdk/s3-request-presigner", () => ({ getSignedUrl: sign }));

async function store(bucket = "private") {
  vi.stubEnv("VOSSARI_PRIVATE_BUCKET", bucket);
  return (await import("./vossari-storage")).privateBooks;
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
  vi.resetModules();
});

it("refuses the public bucket even if a key is available", async () => {
  const s = await store("public");
  expect(await s.ready("journal")).toBe(false);
  await expect(s.link("journal")).rejects.toThrow();
  expect(send).not.toHaveBeenCalled();
});
it("only treats a missing account as empty, and preserves conditional writes", async () => {
  const s = await store();
  send.mockRejectedValueOnce(Object.assign(new Error(), { name: "NoSuchKey" }));
  expect(await s.read(42)).toEqual({ data: { paid: [] }, version: null });
  send.mockRejectedValueOnce(new Error("Service offline"));
  await expect(s.read(42)).rejects.toThrow("Service offline");
  await s.write(42, null, { paid: [] });
  expect(send.mock.calls[2][0].input).toMatchObject({
    IfNoneMatch: "*", Bucket: "private", Key: "vossari/v1/sandbox/accounts/42.json",
  });
  await s.write(42, "old-version", { paid: [] });
  expect(send.mock.calls[3][0].input.IfMatch).toBe("old-version");
});
it("signs a short-lived private ZIP only when the file is ready", async () => {
  const s = await store();
  send.mockResolvedValueOnce({ ContentLength: 90, ContentType: "text/html" });
  await expect(s.link("journal")).rejects.toThrow();
  expect(sign).not.toHaveBeenCalled();
  send.mockResolvedValueOnce({ ContentLength: 90, ContentType: "application/zip" });
  await s.link("journal");
  expect(sign.mock.calls[0][1].input.Key).toBe("vossari/v1/sandbox/editions/journal.zip");
  expect(sign.mock.calls[0][2]).toEqual({ expiresIn: 90 });
});
