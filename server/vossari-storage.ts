import { GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { ENV } from "./_core/env";
import { recordSchema, type LibraryStore } from "./vossari";

// A dedicated private bucket, isolated from the public uploads/CDN namespace.
// The provider must implement conditional PUT and strong read-after-write.
const Bucket = process.env.VOSSARI_PRIVATE_BUCKET;
const namespace = "vossari/v1/" + ENV.paypalEnvironment;
const client = Bucket && Bucket !== ENV.s3Bucket && ENV.s3AccessKeyId && ENV.s3SecretAccessKey
  ? new S3Client({
      region: ENV.s3Region, endpoint: ENV.s3Endpoint || undefined,
      forcePathStyle: Boolean(ENV.s3Endpoint),
      credentials: { accessKeyId: ENV.s3AccessKeyId, secretAccessKey: ENV.s3SecretAccessKey },
    }) : null;

const account = (id: number) => ({ Bucket, Key: namespace + "/accounts/" + id + ".json" });
const edition = (book: string) => ({ Bucket, Key: namespace + "/editions/" + book + ".zip" });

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
    if (!client) return false;
    try {
      const file = await client.send(new HeadObjectCommand(edition(book)));
      return !!file.ContentLength && file.ContentType === "application/zip";
    } catch { return false; }
  },
  async link(book) {
    if (!client || !await this.ready(book)) throw new Error("Edition unavailable");
    return getSignedUrl(client, new GetObjectCommand({
      ...edition(book), ResponseCacheControl: "private, no-store",
      ResponseContentDisposition: 'attachment; filename="' + book + '.zip"',
    }), { expiresIn: 90 });
  },
};
