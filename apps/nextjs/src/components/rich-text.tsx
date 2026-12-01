import { RichText } from "@acme/ui/rich-text";

/**
 * Renders a Payload Lexical rich-text value on the kit's article pages
 * (posts, events, locations, legal, a page's prose block) at the 18px reading
 * size. Accepts the field value as-is (the generated type is the serialized
 * editor state); returns null when empty.
 *
 * The rendering — lists, headings, quotes, links, uploads — is the shared
 * `RichText` from `@acme/ui/rich-text`; modules use that one directly.
 */
export function CmsRichText({ data }: { data: unknown }) {
  return <RichText data={data} size="lg" />;
}
