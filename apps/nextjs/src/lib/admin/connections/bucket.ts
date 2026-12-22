import "server-only";

import { HeadBucketCommand, S3Client } from "@aws-sdk/client-s3";

import type { ResolvedS3Config } from "~/lib/s3-config";

/**
 * The File Storage card's check (docs/CONNECTIONS.md → storage): asks the
 * upload store whether the bucket exists, with the same endpoint, region
 * and keys the uploads use (`resolveS3Config`). A HEAD on the bucket reads
 * nothing and writes nothing.
 */
export type BucketState = "ok" | "missing" | "denied";

/** The S3 answer, sorted. Anything else (no answer at all) throws. */
export function classifyHeadBucketError(error: unknown): BucketState | null {
  const e = error as {
    name?: unknown;
    $metadata?: { httpStatusCode?: unknown };
  } | null;
  const status = e?.$metadata?.httpStatusCode;
  if (e?.name === "NotFound" || e?.name === "NoSuchBucket" || status === 404) {
    return "missing";
  }
  if (
    e?.name === "Forbidden" ||
    e?.name === "AccessDenied" ||
    status === 401 ||
    status === 403
  ) {
    return "denied";
  }
  return null;
}

export async function headBucket(
  config: ResolvedS3Config,
  timeoutMs: number,
): Promise<BucketState> {
  const client = new S3Client({
    endpoint: config.endpoint,
    region: config.region,
    forcePathStyle: config.forcePathStyle,
    credentials: config.credentials,
    maxAttempts: 1,
  });
  try {
    await client.send(new HeadBucketCommand({ Bucket: config.bucket }), {
      abortSignal: AbortSignal.timeout(timeoutMs),
    });
    return "ok";
  } catch (error) {
    const state = classifyHeadBucketError(error);
    if (state) return state;
    throw error;
  } finally {
    client.destroy();
  }
}
