import type { CollectionConfig, Field } from "payload";

import { HEX_COLOR } from "@acme/app";
import { inSection } from "@acme/mod-kit";

import { anyone, isStaff } from "../access";
import { destinationField } from "../fields/destination";

/** Stored since the first release, but the app draws no such part. */
const unused = (field: Field): Field =>
  ({ ...field, admin: { ...field.admin, hidden: true } }) as Field;

/**
 * The native app's welcome slides, shown to signed-out people before Log in
 * and Sign up (both buttons are fixed on every slide). The app reads the
 * active ones by `order` each time it opens (useWelcomeSlides in @acme/app),
 * so an edit here needs no new build.
 */
export const Onboarding: CollectionConfig = {
  slug: "onboarding",
  labels: { singular: "Welcome Slide", plural: "App Onboarding" },
  admin: {
    description:
      "The slides people see when they open the iOS or Android app signed out. " +
      "Changes show the next time the app opens. With no active slides, the " +
      "app shows its icon and name. Log in and Sign up are on every slide.",
    useAsTitle: "title",
    ...inSection("channels", 40),
    defaultColumns: ["title", "layout", "order", "active"],
  },
  defaultSort: "order",
  access: {
    read: anyone,
    create: isStaff,
    update: isStaff,
    delete: isStaff,
  },
  fields: [
    {
      name: "layout",
      type: "select",
      required: true,
      defaultValue: "brand",
      options: [
        { label: "App icon", value: "brand" },
        { label: "Picture", value: "picture" },
      ],
      admin: {
        description:
          "App icon: the icon with a centered heading. Picture: a headline " +
          "above a picture, with an optional large line below.",
      },
    },
    { name: "title", type: "text", required: true },
    {
      name: "body",
      type: "textarea",
      admin: { description: "One or two short sentences (optional)." },
    },
    {
      name: "image",
      type: "upload",
      relationTo: "media",
      // The app can't draw SVG files, and videos aren't pictures.
      filterOptions: {
        and: [
          { mimeType: { contains: "image/" } },
          { mimeType: { not_equals: "image/svg+xml" } },
        ],
      },
      admin: {
        condition: (_, s) => s.layout === "picture",
        description:
          "PNG, JPEG or WebP, upright, on a transparent background or with " +
          "its own frame. Blank shows a simple drawing of a phone.",
      },
    },
    {
      name: "pictureLabel",
      type: "text",
      maxLength: 24,
      admin: {
        condition: (_, s) => s.layout === "picture",
        description:
          "A small label on the picture, such as “Day 1” (optional).",
      },
    },
    {
      name: "highlight",
      label: "Large Line",
      type: "text",
      maxLength: 40,
      admin: {
        condition: (_, s) => s.layout === "picture",
        description:
          "A few large words under the picture, such as “Free” (optional).",
      },
    },
    unused({
      name: "animation",
      type: "upload",
      relationTo: "media",
    }),
    unused({
      name: "cta",
      label: "CTA",
      type: "group",
      fields: [{ name: "label", type: "text" }, destinationField()],
    }),
    {
      name: "secondaryCta",
      label: "Text Link",
      type: "group",
      admin: {
        description:
          "A small link under the text, such as “How it works” (optional). " +
          "It opens the website inside the app.",
      },
      fields: [{ name: "label", type: "text" }, destinationField()],
    },
    unused({
      name: "isFinalSlide",
      type: "checkbox",
      defaultValue: false,
    }),
    {
      name: "order",
      type: "number",
      required: true,
      defaultValue: 0,
      admin: { position: "sidebar", description: "Lowest first." },
    },
    {
      name: "backgroundColor",
      type: "text",
      validate: (value: unknown) =>
        !value ||
        (typeof value === "string" && HEX_COLOR.test(value)) ||
        "Enter a hex color such as #101524.",
      admin: {
        description:
          "Hex, such as #101524 (optional). Blank follows the app's light or " +
          "dark theme; text turns light or dark to stay readable.",
      },
    },
    {
      name: "active",
      type: "checkbox",
      defaultValue: true,
      admin: { position: "sidebar" },
    },
  ],
};
