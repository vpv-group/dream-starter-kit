/**
 * Server-rendered web entry (RSC pages using the Payload Local API) — kept
 * separate from ./web so the client islands never pull payload/node modules
 * into client chunks.
 */
export { DocsIndexPage, metadata } from "./docs-index-page";
export { DocsDetailPage, generateMetadata } from "./docs-detail-page";
