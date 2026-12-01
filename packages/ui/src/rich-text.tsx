import type { DefaultNodeTypes } from "@payloadcms/richtext-lexical";
import type { JSXConvertersFunction } from "@payloadcms/richtext-lexical/react";
import { RichText as LexicalRichText } from "@payloadcms/richtext-lexical/react";

import { cn } from "./index";

/**
 * Where each collection's documents live on the site, for internal links and
 * relationships placed in rich text. `{slug}` and `{id}` are filled from the
 * linked document; a path without either is that collection's list page.
 * A module passes its own collections through the `paths` prop.
 */
export const CONTENT_PATHS: Readonly<Record<string, string>> = {
  pages: "/{slug}",
  posts: "/posts/{slug}",
  events: "/events/{slug}",
  locations: "/locations/{slug}",
  legal: "/legal/{slug}",
  videos: "/videos",
  audio: "/audio",
  photos: "/photos",
};

interface LinkedDoc {
  id?: unknown;
  slug?: unknown;
  [key: string]: unknown;
}

function asDoc(value: unknown): LinkedDoc {
  return typeof value === "object" && value !== null
    ? (value as LinkedDoc)
    : { id: value };
}

/**
 * The site URL of a linked document, or null when its collection has no page
 * or the document wasn't loaded deep enough to know its slug.
 */
export function contentHref(
  collection: string,
  value: unknown,
  paths: Readonly<Record<string, string>> = CONTENT_PATHS,
): string | null {
  const pattern = paths[collection];
  if (!pattern) return null;
  const doc = asDoc(value);
  const slug = typeof doc.slug === "string" && doc.slug ? doc.slug : null;
  const id =
    typeof doc.id === "string" || typeof doc.id === "number"
      ? String(doc.id)
      : null;
  if (pattern.includes("{slug}") && !slug) return null;
  if (pattern.includes("{id}") && !id) return null;
  // The home page is stored as the `pages` document "home".
  if (collection === "pages" && slug === "home") return "/";
  return pattern
    .replaceAll("{slug}", encodeURIComponent(slug ?? ""))
    .replaceAll("{id}", encodeURIComponent(id ?? ""));
}

function docTitle(value: unknown): string | null {
  const doc = asDoc(value);
  for (const key of ["title", "name"]) {
    const v = doc[key];
    if (typeof v === "string" && v.trim()) return v;
  }
  return null;
}

/**
 * Payload's node → JSX converters, with the site's links, relationships and
 * uploads. Exported for a caller that renders with Payload's own `RichText`.
 */
export const richTextConverters =
  (
    paths: Readonly<Record<string, string>> = CONTENT_PATHS,
  ): JSXConvertersFunction<DefaultNodeTypes> =>
  ({ defaultConverters }) => ({
    ...defaultConverters,

    // Internal links go to the linked document's page. One that can't be
    // resolved keeps its text and drops the link, rather than pointing at "#".
    link: ({ node, nodesToJSX }) => {
      const children = nodesToJSX({ nodes: node.children });
      const { doc, linkType, newTab, url } = node.fields;
      const href =
        linkType === "internal"
          ? doc
            ? contentHref(doc.relationTo, doc.value, paths)
            : null
          : (url ?? null);
      if (!href) return <>{children}</>;
      return (
        <a
          href={href}
          rel={newTab ? "noopener noreferrer" : undefined}
          target={newTab ? "_blank" : undefined}
        >
          {children}
        </a>
      );
    },

    // A document placed in the text (the editor's Relationship) shows as a
    // link card to it.
    relationship: ({ node }) => {
      const href = contentHref(node.relationTo, node.value, paths);
      const title = docTitle(node.value);
      if (!href || !title) return null;
      return (
        <a className="rich-text-relationship" href={href}>
          {title}
        </a>
      );
    },

    // Images keep Payload's responsive <picture>; video and audio files get
    // a player instead of a link to the file.
    upload: (args) => {
      const file = asDoc(args.node.value);
      const mimeType = typeof file.mimeType === "string" ? file.mimeType : "";
      if (typeof file.url === "string" && mimeType.startsWith("video/")) {
        return <video controls preload="metadata" src={file.url} />;
      }
      if (typeof file.url === "string" && mimeType.startsWith("audio/")) {
        return <audio controls preload="metadata" src={file.url} />;
      }
      const fallback = defaultConverters.upload;
      return typeof fallback === "function" ? fallback(args) : fallback;
    },

    // A node this site has no renderer for (say, an editor block added
    // without a converter) is left out; Payload would print "unknown node".
    unknown: () => null,
  });

const SIZES = {
  sm: "prose-sm",
  base: "",
  lg: "prose-lg",
} as const;

/**
 * Renders a Payload rich-text (Lexical) value the way it was written in the
 * editor: headings, bulleted / numbered / check lists, quotes, links,
 * dividers, alignment, indents, inline styles and uploads. Works in server
 * and client components.
 *
 * Every rich-text field on the site goes through this one component, so
 * they all look the same. The look itself is Tailwind Typography (`prose`),
 * bound to the theme in `@acme/tailwind-config/rich-text`.
 *
 * Accepts the field value as-is (the generated type is the serialized editor
 * state); renders nothing when it is empty.
 */
export function RichText({
  data,
  size = "base",
  paths,
  className,
}: {
  data: unknown;
  /** Body text size: 14px, 16px or 18px. */
  size?: keyof typeof SIZES;
  /** Extra collection → path patterns for internal links (see CONTENT_PATHS). */
  paths?: Readonly<Record<string, string>>;
  className?: string;
}) {
  if (!data || typeof data !== "object" || !("root" in data)) return null;
  return (
    <LexicalRichText
      className={cn("prose max-w-none", SIZES[size], className)}
      converters={richTextConverters(
        paths ? { ...CONTENT_PATHS, ...paths } : CONTENT_PATHS,
      )}
      data={data as React.ComponentProps<typeof LexicalRichText>["data"]}
    />
  );
}
