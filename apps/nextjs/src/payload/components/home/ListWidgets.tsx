import type { PayloadRequest, WidgetServerProps } from "payload";
import { Banner, Link, Pill } from "@payloadcms/ui";
import { Forbidden } from "payload";

import { timeAgo } from "~/lib/admin/relative-time";
import { adminHref, WidgetEmpty, WidgetFrame } from "./Widget";

/** Where drafts are looked for: the content types with a draft state. */
const DRAFT_COLLECTIONS: { slug: string; label: string; title: string }[] = [
  { slug: "posts", label: "Posts", title: "title" },
  { slug: "videos", label: "Videos", title: "title" },
  { slug: "series", label: "Series", title: "title" },
  { slug: "lessons", label: "Lessons", title: "title" },
  { slug: "events", label: "Events", title: "title" },
  { slug: "locations", label: "Locations", title: "name" },
  { slug: "pages", label: "Pages", title: "title" },
];
const LIST_LENGTH = 5;

/** A field's value when it is text; otherwise nothing. */
const text = (value: unknown): string =>
  typeof value === "string" ? value : "";

interface Row {
  id: number | string;
  title: string;
  updatedAt: string;
  collection: string;
  label: string;
}

interface Found {
  docs: Record<string, unknown>[];
  /** The query failed (not "not installed" or "not allowed"). */
  failed: boolean;
}

/**
 * Find by slug. A collection that isn't installed, or that this person can't
 * read, is skipped quietly; any other failure is logged and reported, so
 * the widget can say so instead of looking empty (PLAN §18.2).
 */
async function findRecent(
  req: PayloadRequest,
  collection: string,
  args: Record<string, unknown>,
): Promise<Found> {
  if (!(collection in req.payload.collections)) {
    return { docs: [], failed: false };
  }
  try {
    const result = await req.payload.find({
      collection,
      depth: 0,
      limit: LIST_LENGTH,
      overrideAccess: false,
      pagination: false,
      req,
      sort: "-updatedAt",
      ...args,
    } as Parameters<typeof req.payload.find>[0]);
    return {
      docs: result.docs as unknown as Record<string, unknown>[],
      failed: false,
    };
  } catch (error) {
    if (error instanceof Forbidden) return { docs: [], failed: false };
    req.payload.logger.warn(`[admin-home] ${collection}: ${String(error)}`);
    return { docs: [], failed: true };
  }
}

/** The small error a widget shows when some of its data didn't load. */
function LoadError({ children }: { children: string }) {
  return (
    <Banner className="kit-widget__error" type="error">
      {children}
    </Banner>
  );
}

/** Home → Recent Drafts: the unpublished work staff touched last. */
export async function RecentDraftsWidget({ req }: WidgetServerProps) {
  const adminRoute = req.payload.config.routes.admin;
  const found = await Promise.all(
    DRAFT_COLLECTIONS.map(async ({ slug, label, title }) => {
      const result = await findRecent(req, slug, {
        draft: true,
        where: { _status: { equals: "draft" } },
      });
      return {
        failed: result.failed,
        rows: result.docs.map((doc): Row => ({
          id: doc.id as number | string,
          title:
            typeof doc[title] === "string" && doc[title]
              ? doc[title]
              : "Untitled",
          updatedAt: text(doc.updatedAt),
          collection: slug,
          label,
        })),
      };
    }),
  );
  const failed = found.some((f) => f.failed);
  const rows = found
    .flatMap((f) => f.rows)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, LIST_LENGTH);

  return (
    <WidgetFrame title="Recent Drafts">
      {failed ? (
        <LoadError>
          Some drafts couldn&apos;t be loaded. Try again soon.
        </LoadError>
      ) : null}
      {rows.length === 0 && failed ? null : rows.length === 0 ? (
        <WidgetEmpty>No drafts. Everything is published.</WidgetEmpty>
      ) : (
        <ul className="kit-list">
          {rows.map((row) => (
            <li className="kit-list__row" key={`${row.collection}-${row.id}`}>
              <span className="kit-list__main">
                <Link
                  href={adminHref(
                    adminRoute,
                    `/collections/${row.collection}/${row.id}`,
                  )}
                  prefetch={false}
                >
                  {row.title}
                </Link>
                <span className="kit-list__meta">
                  {row.label} · edited {timeAgo(row.updatedAt).toLowerCase()}
                </span>
              </span>
              <Pill pillStyle="light-gray" size="small">
                Draft
              </Pill>
            </li>
          ))}
        </ul>
      )}
    </WidgetFrame>
  );
}

/** Home → Latest Comments: what members said last, newest first. */
export async function LatestCommentsWidget({ req }: WidgetServerProps) {
  const adminRoute = req.payload.config.routes.admin;
  const { docs, failed } = await findRecent(req, "comments", {
    depth: 1,
    sort: "-createdAt",
    select: {
      body: true,
      author: true,
      status: true,
      reportCount: true,
      createdAt: true,
    },
  });

  return (
    <WidgetFrame
      aside={
        docs.length > 0 ? (
          <Link
            href={adminHref(adminRoute, "/collections/comments")}
            prefetch={false}
          >
            View All
          </Link>
        ) : null
      }
      title="Latest Comments"
    >
      {failed ? (
        <LoadError>Comments couldn&apos;t be loaded. Try again soon.</LoadError>
      ) : docs.length === 0 ? (
        <WidgetEmpty>No comments yet.</WidgetEmpty>
      ) : (
        <ul className="kit-list">
          {docs.map((doc) => {
            const author = doc.author as
              { displayName?: string | null } | number | null;
            const name =
              author && typeof author === "object"
                ? (author.displayName ?? "A member")
                : "A member";
            const body = text(doc.body);
            const reported = Number(doc.reportCount ?? 0) > 0;
            return (
              <li className="kit-list__row" key={String(doc.id)}>
                <span className="kit-list__main">
                  <Link
                    href={adminHref(
                      adminRoute,
                      `/collections/comments/${String(doc.id)}`,
                    )}
                    prefetch={false}
                  >
                    “{body.length > 90 ? `${body.slice(0, 90)}…` : body}”
                  </Link>
                  <span className="kit-list__meta">
                    {name} · {timeAgo(text(doc.createdAt))}
                  </span>
                </span>
                {reported ? (
                  <Pill pillStyle="error" size="small">
                    Reported
                  </Pill>
                ) : doc.status === "pending" ? (
                  <Pill pillStyle="warning" size="small">
                    Pending
                  </Pill>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </WidgetFrame>
  );
}
