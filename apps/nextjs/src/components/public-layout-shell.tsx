"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";

/**
 * Public marketing chrome. Published note share links (`/notes/share/…`) render
 * without the site header/footer so the module can own a Notion-style publish
 * surface (title + body only).
 */
export function PublicLayoutShell({
  header,
  footer,
  children,
}: {
  header: ReactNode;
  footer: ReactNode;
  children: ReactNode;
}) {
  const pathname = usePathname() ?? "";
  const isPublishedNote = /^\/notes\/share(\/|$)/.test(pathname);

  if (isPublishedNote) {
    return <>{children}</>;
  }

  return (
    <div className="flex min-h-screen flex-col">
      {header}
      <div className="flex-1">{children}</div>
      {footer}
    </div>
  );
}
