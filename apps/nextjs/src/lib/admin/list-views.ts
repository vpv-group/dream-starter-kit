import type { CollectionConfig, Where } from "payload";

/**
 * Saved views and Group By on the admin's lists
 * (docs/design/admin-navigation/PLAN.md §23.1–§23.2), using Payload's own
 * query presets and `admin.groupBy`.
 *
 * Pure config: payload.config.ts imports it.
 */

/**
 * The kit's lists that get saved views (Payload's Presets control). These
 * slugs are options of a stored select on Payload's presets collection, so
 * the set only changes with a Payload migration; it holds the kit's own
 * collections that have a list people filter. A module's collection joins
 * when the module ships that migration.
 */
export const SAVED_VIEW_COLLECTIONS = [
  "posts",
  "videos",
  "audio",
  "photos",
  "series",
  "lessons",
  "events",
  "locations",
  "media",
  "community-posts",
  "comments",
  "reviews",
  "reports",
  "users",
  "enrollments",
  "notifications",
  "banners",
  "pages",
  "legal",
  "payload-jobs",
  "categories",
  "tags",
  "space-groups",
  "feed-tokens",
  "forms",
  "kit-modules",
] as const;

/** The kit's lists that can be grouped (Payload's Group By control). */
export const GROUP_BY_COLLECTIONS = [
  "posts",
  "videos",
  "audio",
  "photos",
  "series",
  "lessons",
  "events",
  "community-posts",
  "comments",
  "reports",
  "users",
  "enrollments",
  "notifications",
  "payload-jobs",
] as const;

/** Turn the two list features on for the collections above. */
export function withListViews(collection: CollectionConfig): CollectionConfig {
  const savedViews = (SAVED_VIEW_COLLECTIONS as readonly string[]).includes(
    collection.slug,
  );
  const groupBy = (GROUP_BY_COLLECTIONS as readonly string[]).includes(
    collection.slug,
  );
  if (!savedViews && !groupBy) return collection;
  return {
    ...collection,
    ...(savedViews ? { enableQueryPresets: true } : {}),
    ...(groupBy ? { admin: { ...collection.admin, groupBy: true } } : {}),
  };
}

/** A shared saved view the kit seeds: everyone on staff sees it. */
export interface SeededView {
  collection: (typeof SAVED_VIEW_COLLECTIONS)[number];
  title: string;
  where: Where;
  groupBy?: string;
}

/** The lists whose collection has drafts (`versions.drafts`), so `_status`. */
export const DRAFT_TYPES = [
  "posts",
  "videos",
  "series",
  "lessons",
  "events",
  "locations",
  "pages",
  "legal",
] as const;

/**
 * Views an earlier release seeded that can't work: Audio and Photos have no
 * drafts, so a "Drafts" view (`_status`) errors. The seed removes them.
 */
export const RETIRED_SEEDED_VIEWS: { collection: string; title: string }[] = [
  { collection: "audio", title: "Drafts" },
  { collection: "photos", title: "Drafts" },
];

/**
 * The views every site starts with. Staff can add their own from any list
 * (Presets → Save); admins can change or remove these.
 */
export const SEEDED_VIEWS: SeededView[] = [
  {
    collection: "users",
    title: "Members",
    where: { roles: { not_in: ["admin", "editor", "author"] } },
  },
  {
    collection: "users",
    title: "Staff",
    where: { roles: { in: ["admin", "editor", "author"] } },
  },
  {
    collection: "users",
    title: "Invited",
    where: { memberStatus: { equals: "invited" } },
  },
  {
    collection: "users",
    title: "Suspended",
    where: { memberStatus: { in: ["suspended", "banned"] } },
  },
  {
    collection: "reports",
    title: "Open",
    where: { status: { equals: "open" } },
  },
  {
    collection: "comments",
    title: "Pending",
    where: { status: { equals: "pending" } },
  },
  {
    collection: "comments",
    title: "Hidden",
    where: { status: { equals: "spam" } },
  },
  {
    collection: "notifications",
    title: "Scheduled",
    where: { status: { equals: "scheduled" } },
  },
  {
    collection: "notifications",
    title: "Failed",
    where: { status: { equals: "failed" } },
  },
  {
    collection: "payload-jobs",
    title: "Failed",
    where: { hasError: { equals: true } },
  },
  {
    collection: "payload-jobs",
    title: "Waiting",
    where: { hasError: { not_equals: true } },
  },
  {
    collection: "feed-tokens",
    title: "Active",
    where: { revoked: { not_equals: true } },
  },
  {
    collection: "feed-tokens",
    title: "Revoked",
    where: { revoked: { equals: true } },
  },
  {
    collection: "kit-modules",
    title: "Enabled",
    where: { enabled: { equals: true } },
  },
  {
    collection: "kit-modules",
    title: "Disabled",
    where: { enabled: { equals: false } },
  },
  ...(
    [
      ["Courses", "course"],
      ["Podcast Shows", "podcast"],
      ["Playlists", "playlist"],
      ["Seasons", "season"],
    ] as const
  ).map(([title, kind]): SeededView => ({
    collection: "series",
    title,
    where: { kind: { equals: kind } },
  })),
  ...DRAFT_TYPES.map((collection): SeededView => ({
    collection,
    title: "Drafts",
    where: { _status: { equals: "draft" } },
  })),
];

/** Sharing for a seeded view: all staff read it; admins change or remove it. */
export const SEEDED_VIEW_ACCESS = {
  read: { constraint: "everyone" },
  update: { constraint: "admins" },
  delete: { constraint: "admins" },
} as const;
