import { GetBucketVersioningCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { ENV } from "./_core/env";
import { recordSchema, type LibraryStore } from "./vossari";

// A dedicated private bucket, isolated from the public uploads/CDN namespace.
// The provider must implement conditional PUT and strong read-after-write.
const Bucket = process.env.VOSSARI_PRIVATE_BUCKET;
const namespace = "vossari/v1/" + ENV.paypalEnvironment;
const live = ENV.paypalEnvironment === "live";
const receiptRegion = process.env.VOSSARI_RECEIPTS_REGION?.trim();
const receiptKey = process.env.VOSSARI_RECEIPTS_ACCESS_KEY_ID?.trim();
const receiptSecret = process.env.VOSSARI_RECEIPTS_SECRET_ACCESS_KEY?.trim();
const dedicated = live || Boolean(receiptRegion || receiptKey || receiptSecret);
const privateBucket = Bucket && Bucket !== ENV.s3Bucket;

function receiptClient() {
  if (!privateBucket) return null;
  if (dedicated) {
    if (!receiptRegion || !/^[a-z]{2}(?:-[a-z]+)+-\d+$/.test(receiptRegion) || !receiptKey || !receiptSecret ||
        receiptKey === ENV.s3AccessKeyId) return null;
    return new S3Client({
      region: receiptRegion, endpoint: `https://s3.${receiptRegion}.amazonaws.com`,
      credentials: { accessKeyId: receiptKey, secretAccessKey: receiptSecret },
    });
  }
  // Existing local sandbox fixtures only. Live never inherits shared S3 credentials.
  if (!ENV.s3AccessKeyId || !ENV.s3SecretAccessKey) return null;
  return new S3Client({
    region: ENV.s3Region, endpoint: ENV.s3Endpoint || undefined,
    forcePathStyle: Boolean(ENV.s3Endpoint),
    credentials: { accessKeyId: ENV.s3AccessKeyId, secretAccessKey: ENV.s3SecretAccessKey },
  });
}
const client = receiptClient();

const account = (id: number) => ({ Bucket, Key: namespace + "/accounts/" + id + ".json" });
// Keep account writes on the conditional store. Railway holds only read-only editions.
const editionBucket = process.env.VOSSARI_RAILWAY_BUCKET;
const accessKeyId = process.env.VOSSARI_RAILWAY_READ_ONLY_ACCESS_KEY_ID;
const secretAccessKey = process.env.VOSSARI_RAILWAY_READ_ONLY_SECRET_ACCESS_KEY;
const endpoint = process.env.VOSSARI_RAILWAY_ENDPOINT;
const separate = live || Boolean(editionBucket || accessKeyId || secretAccessKey || endpoint);
const editions = !separate ? client :
  client && editionBucket && editionBucket !== Bucket && editionBucket !== ENV.s3Bucket &&
  accessKeyId?.trim() && accessKeyId !== receiptKey && secretAccessKey?.trim() && endpoint && /^https:\/\/[a-z0-9-]+\.storageapi\.dev\/?$/.test(endpoint)
    ? new S3Client({
        region: "auto", endpoint, forcePathStyle: false,
        credentials: { accessKeyId, secretAccessKey },
      }) : null;
const edition = (book: string) => ({ Bucket: separate ? editionBucket : Bucket, Key: namespace + "/editions/" + book + ".zip" });

export const storageConfigured = Boolean(client && editions);

async function editionExists(book: string) {
  if (!editions) return false;
  const file = await editions.send(new HeadObjectCommand(edition(book)));
  return !!file.ContentLength && file.ContentType === "application/zip";
}

export const privateBooks: LibraryStore = {
  async read(id) {
    if (client) {
      try {
        const result = await client.send(new GetObjectCommand(account(id)));
        if (!result.Body || !result.ETag) throw new Error("Missing library data");
        const data = recordSchema.parse(JSON.parse(await result.Body.transformToString()));
        return { version: result.ETag, data };
      } catch (error) {
        if (!(error instanceof Error && error.name === "NoSuchKey")) throw error;
      }
    }
    return { version: null, data: { paid: [] } };
  },
  async write(id, version, data) {
    if (!client) throw new Error("Library unavailable");
    await client.send(new PutObjectCommand({
      ...account(id), Body: JSON.stringify(recordSchema.parse(data)), ContentType: "application/json",
      CacheControl: "private, no-store", ...(version ? { IfMatch: version } : { IfNoneMatch: "*" }),
    }));
  },
  async ready(book) {
    if (!client || !editions) return false;
    try {
      if (dedicated) {
        const versioning = await client.send(new GetBucketVersioningCommand({ Bucket }));
        if (versioning.Status !== "Enabled") return false;
      }
      return await editionExists(book);
    } catch { return false; }
  },
  async link(book) {
    // A suspended versioning policy stops new charges, not previous purchases.
    if (!editions || !await editionExists(book)) throw new Error("Edition unavailable");
    return getSignedUrl(editions, new GetObjectCommand({
      ...edition(book), ResponseCacheControl: "private, no-store",
      ResponseContentDisposition: 'attachment; filename="' + book + '.zip"',
    }), { expiresIn: 90 });
  },
};
