import type { CollectionConfig } from "payload";

import { inSection } from "@acme/mod-kit";

import { generatePreviewPath, previewBreakpoints } from "../../lib/preview";
import {
  isWriter,
  premiumFieldAccess,
  publishedOwnOrStaff,
  staffFieldAccess,
  staffOrOwnAuthor,
} from "../access";
import { accessLevelField } from "../fields/access-level";
import { commentsEnabledField } from "../fields/comments-enabled";
import { generatedImageFields } from "../fields/generated-images";
import { slugField } from "../fields/slug";
import { assignOwner } from "../hooks/assign-owner";
import { generateImagesHook, syncImageUrls } from "../hooks/generate-images";
import { postImages } from "../image-collections";

/** Rough reading time (minutes) from the Lexical body's text content. */
function estimateReadingTime(body: unknown): number | null {
  if (!body || typeof body !== "object") return null;
  let words = 0;
  const walk = (node: unknown) => {
    if (!node || typeof node !== "object") return;
    const n = node as { text?: unknown; children?: unknown[] };
    if (typeof n.text === "string") {
      words += n.text.split(/\s+/).filter(Boolean).length;
    }
    if (Array.isArray(n.children)) n.children.forEach(walk);
  };
  walk((body as { root?: unknown }).root);
  return words > 0 ? Math.max(1, Math.ceil(words / 200)) : null;
}

/** Editorial long-form posts (the kit's blog). Drafts + scheduled publish. */
export const Posts: CollectionConfig = {
  slug: "posts",
  trash: true,
  folders: true,
  admin: {
    description:
      "Articles for your site and app. Save a draft, then publish or schedule it.",
    useAsTitle: "title",
    ...inSection("content", 10),
    defaultColumns: [
      "title",
      "_status",
      "authorName",
      "categories",
      "publishedAt",
    ],
    listSearchableFields: ["title", "excerpt"],
    // Live Preview: the admin iframe loads /next/preview, which enables draft
    // mode and renders the post's draft (see lib/preview + /next/preview route).
    livePreview: {
      url: ({ data }) =>
        generatePreviewPath({
          collection: "posts",
          slug: typeof data.slug === "string" ? data.slug : undefined,
        }),
      breakpoints: previewBreakpoints,
    },
    preview: (doc) =>
      generatePreviewPath({
        collection: "posts",
        slug: typeof doc.slug === "string" ? doc.slug : undefined,
      }),
  },
  versions: { drafts: { schedulePublish: true }, maxPerDoc: 25 },
  // Authors write their own posts (PLAN §25): they see published posts and
  // their own drafts, and edit only their own; staff edit all.
  access: {
    read: publishedOwnOrStaff("author"),
    create: isWriter,
    update: staffOrOwnAuthor("author"),
    delete: staffOrOwnAuthor("author"),
  },
  // Generation runs BEFORE the URL-sync hook so the cache picks up new media.
  // An author's new post is theirs (staff may pick any author).
  hooks: {
    beforeChange: [
      assignOwner("author"),
      generateImagesHook(postImages),
      syncImageUrls(postImages),
    ],
  },
  fields: [
    // Searched from the list (listSearchableFields): indexed.
    { name: "title", type: "text", required: true, index: true },
    slugField(),
    {
      name: "excerpt",
      type: "textarea",
      admin: { description: "Feed/preview text." },
    },
    {
      name: "body",
      type: "richText",
      // Premium gate: Payload strips the body for a non-entitled viewer when
      // accessLevel = "premium"/"members", so it never leaves the server. The
      // on-page paywall shows the excerpt teaser instead. CMS-configurable via
      // the accessLevel field below; unlocked by an active Stripe subscription.
      access: { read: premiumFieldAccess },
    },
    {
      name: "featuredImage",
      type: "upload",
      relationTo: "media",
      admin: { description: "Landscape hero image." },
    },
    {
      name: "cardImage",
      type: "upload",
      relationTo: "media",
      admin: { description: "Portrait card for the mobile feed (optional)." },
    },
    {
      name: "gallery",
      type: "upload",
      relationTo: "media",
      hasMany: true,
      admin: { description: "Inline images." },
    },
    {
      name: "author",
      type: "relationship",
      relationTo: "users",
      filterOptions: { roles: { in: ["author", "editor", "admin"] } },
      // A searchable drawer, not a long dropdown (PLAN §24 #9).
      admin: { appearance: "drawer" },
      // An author can't hand their post to someone else.
      access: { update: staffFieldAccess },
    },
    {
      name: "coAuthors",
      type: "relationship",
      relationTo: "users",
      hasMany: true,
      filterOptions: { roles: { in: ["author", "editor", "admin"] } },
    },
    {
      name: "categories",
      type: "relationship",
      relationTo: "categories",
      hasMany: true,
    },
    { name: "tags", type: "relationship", relationTo: "tags", hasMany: true },
    {
      name: "relatedPosts",
      type: "relationship",
      relationTo: "posts",
      hasMany: true,
      admin: { description: "“Read next” suggestions." },
    },
    {
      name: "readingTime",
      type: "number",
      virtual: true,
      admin: { readOnly: true, description: "Computed minutes (not stored)." },
      hooks: {
        afterRead: [({ siblingData }) => estimateReadingTime(siblingData.body)],
      },
    },
    {
      // Flattens the author into list views/API responses without a populate.
      name: "authorName",
      type: "text",
      virtual: "author.displayName",
    },
    accessLevelField(),
    {
      name: "featured",
      type: "checkbox",
      defaultValue: false,
      admin: { position: "sidebar", description: "Pin to home/feed." },
    },
    commentsEnabledField(),
    {
      name: "publishedAt",
      type: "date",
      index: true,
      admin: {
        position: "sidebar",
        date: { pickerAppearance: "dayAndTime" },
      },
    },
    {
      name: "comments",
      type: "join",
      collection: "comments",
      on: "target",
    },
    ...generatedImageFields(postImages),
  ],
};
