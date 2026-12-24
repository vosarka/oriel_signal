import { afterEach, expect, it, vi } from "vitest";

const { send, sign, init } = vi.hoisted(() => ({ init: vi.fn(), send: vi.fn(), sign: vi.fn() }));
vi.mock("./_core/env", () => ({
  ENV: { s3AccessKeyId: "test", s3SecretAccessKey: "test", paypalEnvironment: "sandbox", s3Bucket: "public" },
}));
vi.mock("./vossari-paypal", () => ({}));
vi.mock("@aws-sdk/client-s3", () => {
  class Command { constructor(public input: unknown) {} }
  return {
    S3Client: class { constructor(options: unknown) { init(options); } send = send; },
    GetBucketVersioningCommand: Command, HeadObjectCommand: Command, GetObjectCommand: Command, PutObjectCommand: Command,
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

it("isolates Railway edition reads from account writes", async () => {
  vi.stubEnv("VOSSARI_RAILWAY_BUCKET", "sandbox-editions");
  vi.stubEnv("VOSSARI_RAILWAY_ENDPOINT", "https://t3.storageapi.dev");
  vi.stubEnv("VOSSARI_RAILWAY_READ_ONLY_ACCESS_KEY_ID", "reader");
  vi.stubEnv("VOSSARI_RAILWAY_READ_ONLY_SECRET_ACCESS_KEY", "fixture");
  const s = await store();
  expect(init).toHaveBeenLastCalledWith(expect.objectContaining({
    forcePathStyle: false, endpoint: "https://t3.storageapi.dev",
    credentials: { accessKeyId: "reader", secretAccessKey: "fixture" },
  }));
  send.mockResolvedValueOnce({ ContentLength: 90, ContentType: "application/zip" });
  await s.link("journal");
  expect(sign.mock.calls[0][1].input.Bucket).toBe("sandbox-editions");
  await s.write(42, null, { paid: [] });
  expect(send.mock.calls[1][0].input.Bucket).toBe("private");
});

it.each(["public", "private", ""])("blocks invalid Railway bucket %s", async bucket => {
  vi.stubEnv("VOSSARI_RAILWAY_BUCKET", bucket);
  vi.stubEnv("VOSSARI_RAILWAY_ENDPOINT", "https://t3.storageapi.dev");
  vi.stubEnv("VOSSARI_RAILWAY_READ_ONLY_ACCESS_KEY_ID", "reader");
  vi.stubEnv("VOSSARI_RAILWAY_READ_ONLY_SECRET_ACCESS_KEY", "fixture");
  expect(await (await store()).ready("journal")).toBe(false);
  expect(send).not.toHaveBeenCalled();
});

async function liveStorage() {
  const { ENV } = await import("./_core/env");
  const previous = ENV.paypalEnvironment;
  ENV.paypalEnvironment = "live";
  try { return await store("receipts"); }
  finally { ENV.paypalEnvironment = previous; }
}

function dedicatedConfig() {
  vi.stubEnv("VOSSARI_RECEIPTS_REGION", "eu-west-1");
  vi.stubEnv("VOSSARI_RECEIPTS_ACCESS_KEY_ID", "writer");
  vi.stubEnv("VOSSARI_RECEIPTS_SECRET_ACCESS_KEY", "fixture-w");
  vi.stubEnv("VOSSARI_RAILWAY_BUCKET", "editions");
  vi.stubEnv("VOSSARI_RAILWAY_ENDPOINT", "https://t3.storageapi.dev");
  vi.stubEnv("VOSSARI_RAILWAY_READ_ONLY_ACCESS_KEY_ID", "reader");
  vi.stubEnv("VOSSARI_RAILWAY_READ_ONLY_SECRET_ACCESS_KEY", "fixture-r");
}

it("never inherits shared credentials for live receipts", async () => {
  const s = await liveStorage();
  await expect(s.write(42, null, { paid: [] })).rejects.toThrow();
  expect(await s.ready("journal")).toBe(false);
  expect(init).not.toHaveBeenCalled();
});

it.each(["RECEIPTS_REGION", "RECEIPTS_ACCESS_KEY_ID", "RECEIPTS_SECRET_ACCESS_KEY",
  "RAILWAY_BUCKET", "RAILWAY_ENDPOINT", "RAILWAY_READ_ONLY_ACCESS_KEY_ID",
  "RAILWAY_READ_ONLY_SECRET_ACCESS_KEY"])("rejects incomplete live storage without %s", async key => {
  dedicatedConfig();
  vi.stubEnv("VOSSARI_" + key, "");
  expect(await (await liveStorage()).ready("journal")).toBe(false);
  expect(send).not.toHaveBeenCalled();
});

it("checks versioning for sales and keeps existing downloads independent", async () => {
  dedicatedConfig();
  const s = await liveStorage();
  expect(init.mock.calls[0][0]).toMatchObject({ region: "eu-west-1", endpoint: "https://s3.eu-west-1.amazonaws.com",
    credentials: { accessKeyId: "writer", secretAccessKey: "fixture-w" } });
  send.mockResolvedValueOnce({ Status: "Suspended" });
  expect(await s.ready("journal")).toBe(false);
  send.mockRejectedValueOnce(new Error("offline"));
  expect(await s.ready("journal")).toBe(false);
  const zip = { ContentLength: 15, ContentType: "application/zip" };
  send.mockResolvedValueOnce({ Status: "Enabled" }).mockResolvedValueOnce(zip);
  expect(await s.ready("journal")).toBe(true);
  expect(send.mock.calls[2][0].input).toEqual({ Bucket: "receipts" });
  send.mockResolvedValueOnce(zip);
  await s.link("journal");
  expect(sign.mock.calls[0][1].input).toMatchObject({ Bucket: "editions", Key: "vossari/v1/live/editions/journal.zip" });
  await s.write(42, null, { paid: [] });
  expect(send.mock.calls.at(-1)?.[0].input).toMatchObject({ Bucket: "receipts", Key: "vossari/v1/live/accounts/42.json", IfNoneMatch: "*" });
});
