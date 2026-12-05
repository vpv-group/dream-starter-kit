import type { ReactNode } from "react";

import { PublicHeader } from "~/components/public-header";
import { PublicLayoutShell } from "~/components/public-layout-shell";
import { SiteFooter } from "~/components/site-footer";

/**
 * Public marketing/content chrome (header + footer), wrapping the Payload-backed
 * pages: home, about/contact, /legal documents, posts, events, videos, audio,
 * photos, locations. Auth and the signed-in app live in sibling route groups
 * with their own layouts. Published note share URLs omit this chrome.
 */
export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <PublicLayoutShell header={<PublicHeader />} footer={<SiteFooter />}>
      {children}
    </PublicLayoutShell>
  );
}
