import type { CollectionConfig } from "payload";
import {
  MetaDescriptionField,
  MetaImageField,
  MetaTitleField,
  OverviewField,
  PreviewField,
} from "@payloadcms/plugin-seo/fields";

import { inSection } from "@acme/mod-kit";

import { isStaff, publishedOrStaff } from "../access";
import { accessLevelField } from "../fields/access-level";
import { generatedImageFields } from "../fields/generated-images";
import { slugField } from "../fields/slug";
import { generateImagesHook, syncImageUrls } from "../hooks/generate-images";
import { seriesImages } from "../image-collections";

/** Apple Podcasts top-level categories (shared by category + subcategory). */
const APPLE_PODCAST_CATEGORIES = [
  "Arts",
  "Business",
  "Comedy",
  "Education",
  "Fiction",
  "Government",
  "Health & Fitness",
  "History",
  "Kids & Family",
  "Leisure",
  "Music",
  "News",
  "Religion & Spirituality",
  "Science",
  "Society & Culture",
  "Sports",
  "TV & Film",
  "Technology",
  "True Crime",
].map((label) => ({
  label,
  value: label.toLowerCase().replace(/[^a-z0-9]+/g, "_"),
}));

/**
 * Groups episodic media, curated playlists/albums, podcast shows and drip
 * courses, discriminated by `kind`. Channel-level podcast RSS metadata lives in
 * the conditional `podcast` group; course/drip settings in `course`. Episodes
 * and lessons point back here (`videos.series`, `audio.series`,
 * `lessons.course`) and surface through the join fields.
 */
export const Series: CollectionConfig = {
  slug: "series",
  trash: true,
  folders: true,
  admin: {
    description:
      "Courses, podcast shows, playlists and seasons that group your content in order.",
    useAsTitle: "title",
    ...inSection("content", 50),
    defaultColumns: ["title", "kind", "_status"],
  },
  versions: { drafts: { schedulePublish: true }, maxPerDoc: 25 },
  defaultPopulate: { title: true, slug: true, kind: true },
  access: {
    read: publishedOrStaff,
    create: isStaff,
    update: isStaff,
    delete: isStaff,
  },
  hooks: {
    beforeChange: [
      generateImagesHook(seriesImages),
      syncImageUrls(seriesImages),
    ],
  },
  fields: [
    {
      type: "tabs",
      tabs: [
        {
          label: "Overview",
          fields: [
            { name: "title", type: "text", required: true },
            { name: "description", type: "richText" },
            {
              name: "parentSeries",
              type: "relationship",
              relationTo: "series",
              admin: { description: "Seasons under a parent series." },
            },
            {
              // Podcast show (channel) metadata → the RSS <channel> + itunes:/podcast:
              // namespaces. Episode-level fields live on `audio`.
              name: "podcast",
              type: "group",
              admin: { condition: (data) => data.kind === "podcast" },
              fields: [
                { name: "itunesAuthor", type: "text" },
                {
                  name: "owner",
                  type: "group",
                  fields: [
                    { name: "name", type: "text" },
                    { name: "email", type: "email" },
                  ],
                },
                { name: "summary", type: "textarea" },
                {
                  name: "artwork",
                  type: "upload",
                  relationTo: "media",
                  admin: { description: "Square show art, ≥1400×1400." },
                },
                {
                  name: "category",
                  type: "select",
                  options: APPLE_PODCAST_CATEGORIES,
                },
                {
                  name: "subcategory",
                  type: "select",
                  options: APPLE_PODCAST_CATEGORIES,
                },
                { name: "explicit", type: "checkbox", defaultValue: false },
                {
                  name: "type",
                  type: "select",
                  defaultValue: "episodic",
                  options: [
                    { label: "Episodic", value: "episodic" },
                    { label: "Serial", value: "serial" },
                  ],
                },
                { name: "language", type: "text", defaultValue: "en" },
                { name: "copyright", type: "text" },
                {
                  name: "link",
                  type: "text",
                  admin: { description: "Show website URL." },
                },
                {
                  name: "podcastGuid",
                  type: "text",
                  admin: { description: "Stable UUID for podcast:guid." },
                },
                { name: "locked", type: "checkbox", defaultValue: false },
                {
                  name: "lockedOwner",
                  type: "email",
                  admin: { condition: (_, s) => Boolean(s.locked) },
                },
                {
                  name: "funding",
                  type: "array",
                  fields: [
                    { name: "url", label: "URL", type: "text", required: true },
                    { name: "label", type: "text" },
                  ],
                },
                { name: "complete", type: "checkbox", defaultValue: false },
                { name: "newFeedUrl", label: "New Feed URL", type: "text" },
                {
                  name: "isPrivate",
                  type: "checkbox",
                  defaultValue: false,
                  admin: {
                    description:
                      "Members-only feed (forces itunes:block; served via feed-tokens).",
                  },
                },
              ],
            },
            {
              // Course/drip settings (kind: course). Lessons point back via
              // lessons.course; enrollment anchors relative drip.
              name: "course",
              type: "group",
              admin: { condition: (data) => data.kind === "course" },
              fields: [
                {
                  name: "instructors",
                  type: "relationship",
                  relationTo: "users",
                  hasMany: true,
                },
                { name: "summary", type: "textarea" },
                { name: "dripEnabled", type: "checkbox", defaultValue: false },
                {
                  name: "dripAnchor",
                  type: "select",
                  defaultValue: "enrollment",
                  options: [
                    { label: "Enrollment (relative)", value: "enrollment" },
                    { label: "Fixed date (absolute)", value: "fixed_date" },
                  ],
                },
                {
                  name: "certificateOnComplete",
                  type: "checkbox",
                  defaultValue: false,
                },
                { name: "estimatedHours", type: "number", min: 0 },
              ],
            },
          ],
        },
        {
          // Children by kind: a course has lessons, a podcast show or album
          // has audio episodes, a series, season or playlist has videos (a
          // plain series may hold both). A tab that can't apply is hidden.
          label: "Lessons",
          admin: { condition: (data) => data.kind === "course" },
          fields: [
            {
              name: "lessons",
              type: "join",
              collection: "lessons",
              on: "course",
              defaultSort: "order",
              admin: {
                defaultColumns: ["order", "title", "duration", "_status"],
              },
            },
          ],
        },
        {
          label: "Episodes",
          admin: {
            condition: (data) =>
              ["podcast", "album", "series"].includes(data.kind as string),
          },
          fields: [
            {
              name: "audioEpisodes",
              type: "join",
              collection: "audio",
              on: "series",
            },
          ],
        },
        {
          label: "Videos",
          admin: {
            condition: (data) =>
              ["series", "season", "playlist"].includes(data.kind as string),
          },
          fields: [
            {
              name: "videoEpisodes",
              type: "join",
              collection: "videos",
              on: "series",
            },
          ],
        },
        {
          // A podcast's private RSS feeds (PLAN §11.6): who has one and
          // whether it's revoked.
          label: "Private Feeds",
          admin: { condition: (data) => data.kind === "podcast" },
          fields: [
            {
              name: "privateFeeds",
              type: "join",
              collection: "feed-tokens",
              on: "show",
              admin: { allowCreate: false },
            },
          ],
        },
        {
          label: "Access",
          fields: [
            {
              name: "requiredPlans",
              type: "relationship",
              relationTo: "mod-billing-plans",
              hasMany: true,
              admin: {
                description:
                  "Plans that unlock this show or course, when Access Level is Premium.",
              },
            },
          ],
        },
        {
          label: "Media",
          fields: [
            { name: "coverArt", type: "upload", relationTo: "media" },
            { name: "featuredImage", type: "upload", relationTo: "media" },
            ...generatedImageFields(seriesImages),
          ],
        },
        {
          // The SEO plugin's fields, placed by hand so they get a tab here
          // (the plugin's own `tabbedUI` would move every listed collection's
          // side-panel fields into a tab). Same `meta` group as before.
          name: "meta",
          label: "SEO",
          fields: [
            OverviewField({
              titlePath: "meta.title",
              descriptionPath: "meta.description",
              imagePath: "meta.image",
            }),
            MetaTitleField({}),
            MetaDescriptionField({}),
            MetaImageField({ relationTo: "media" }),
            PreviewField({
              titlePath: "meta.title",
              descriptionPath: "meta.description",
            }),
          ],
        },
      ],
    },
    // Side panel: what kind of series it is, where it's filed, how it's listed.
    slugField(),
    accessLevelField(),
    {
      name: "kind",
      type: "select",
      required: true,
      defaultValue: "series",
      admin: { position: "sidebar" },
      options: [
        { label: "Series", value: "series" },
        { label: "Season", value: "season" },
        { label: "Playlist", value: "playlist" },
        { label: "Album", value: "album" },
        { label: "Podcast show", value: "podcast" },
        { label: "Course", value: "course" },
      ],
    },
    {
      name: "categories",
      type: "relationship",
      relationTo: "categories",
      hasMany: true,
      admin: { position: "sidebar" },
    },
    {
      name: "tags",
      type: "relationship",
      relationTo: "tags",
      hasMany: true,
      admin: { position: "sidebar" },
    },
    { name: "displayOrder", type: "number", admin: { position: "sidebar" } },
    {
      name: "featured",
      type: "checkbox",
      defaultValue: false,
      admin: { position: "sidebar" },
    },
  ],
};
