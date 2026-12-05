import "server-only";

import type { Payload, PayloadRequest, TypedUser, Where } from "payload";
import { createLocalReq } from "payload";

import type { PermissionSubject } from "@acme/mod-kit/permissions";
import { can, CORE_PERMISSIONS } from "@acme/mod-kit/permissions";

/**
 * Shared by the admin's server-side providers (count pills, alerts, setup
 * steps, Home tiles): count as the user, give up after a time limit, and
 * read the user's own stored preferences.
 */
export const PROVIDER_TIMEOUT_MS = 1_500;

/**
 * Count documents AS THE SIGNED-IN STAFF MEMBER. Throws when they can't read
 * the collection or it isn't installed; callers treat that as "nothing".
 */
export async function countAs(
  req: PayloadRequest,
  collection: string,
  where: Where = {},
): Promise<number> {
  const { totalDocs } = await req.payload.count({
    // By slug, so a collection that isn't installed is simply skipped.
    collection: collection as Parameters<
      typeof req.payload.count
    >[0]["collection"],
    where,
    overrideAccess: false,
    req,
  });
  return totalDocs;
}

/** `countAs`, or 0 when the user can't read it. */
export async function countOrZero(
  req: PayloadRequest,
  collection: string,
  where: Where = {},
): Promise<number> {
  return countAs(req, collection, where).catch(() => 0);
}

export function withTimeout<T>(
  promise: Promise<T>,
  label: string,
  ms: number = PROVIDER_TIMEOUT_MS,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`${label} took longer than ${ms} ms`)),
      ms,
    );
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });
}

/**
 * The request to run providers with. Payload hands most admin components the
 * page's `req`; a custom view's chrome may only get `payload` and `user`, so
 * build one for that user.
 */
export async function adminRequest(props: {
  req?: PayloadRequest;
  payload: Payload;
  user?: TypedUser | null;
}): Promise<PayloadRequest | null> {
  if (props.req?.user) return props.req;
  if (!props.user) return null;
  return createLocalReq({ user: props.user }, props.payload);
}

export function isAdminUser(user: unknown): boolean {
  return can(
    user as PermissionSubject | null,
    CORE_PERMISSIONS.settings,
    "all",
  );
}

/** One of the signed-in user's stored preferences (Payload's own store). */
export async function getAdminPreference<T>(
  req: PayloadRequest,
  key: string,
): Promise<T | null> {
  if (!req.user?.collection) return null;
  const result = await req.payload.find({
    collection: "payload-preferences",
    depth: 0,
    limit: 1,
    pagination: false,
    req,
    where: {
      and: [
        { key: { equals: key } },
        { "user.relationTo": { equals: req.user.collection } },
        { "user.value": { equals: req.user.id } },
      ],
    },
  });
  return (result.docs[0]?.value as T | undefined) ?? null;
}
