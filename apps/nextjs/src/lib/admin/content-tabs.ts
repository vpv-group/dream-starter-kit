import type { CollectionConfig, Field, Plugin } from "payload";

/**
 * Field tabs on published content (PLAN §10.3, §11.4, §11.16): the form's
 * main fields in a **Content** tab and the SEO plugin's `meta` group in an
 * **SEO** tab. Side-panel fields stay where they are (Payload keeps a field
 * in the side panel only at the top level).
 *
 * Both tabs are unnamed, so every field keeps its column: no schema change.
 * A plugin, listed after the SEO and nested-docs plugins so their fields are
 * already there. A collection that already has tabs is left alone.
 */
const inSidebar = (field: Field): boolean =>
  "admin" in field &&
  field.admin?.position === "sidebar";

export function withContentTabs(
  collection: CollectionConfig,
): CollectionConfig {
  if (collection.fields.some((field) => field.type === "tabs")) {
    return collection;
  }
  const meta = collection.fields.find(
    (field) => "name" in field && field.name === "meta",
  );
  const main = collection.fields.filter(
    (field) => field !== meta && !inSidebar(field),
  );
  const sidebar = collection.fields.filter(
    (field) => field !== meta && inSidebar(field),
  );
  return {
    ...collection,
    fields: [
      {
        type: "tabs",
        tabs: [
          { label: "Content", fields: main },
          ...(meta ? [{ label: "SEO", fields: [meta] }] : []),
        ],
      },
      ...sidebar,
    ],
  };
}

export function contentTabs(slugs: readonly string[]): Plugin {
  return (config) => ({
    ...config,
    collections: config.collections?.map((collection) =>
      slugs.includes(collection.slug)
        ? withContentTabs(collection)
        : collection,
    ),
  });
}
