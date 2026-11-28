import type { ReactNode } from "react";
import { Link } from "@payloadcms/ui";
import { formatAdminURL } from "payload/shared";

import "./home.css";

/** An admin-relative path (`/collections/posts`) as a full admin URL. */
export function adminHref(adminRoute: string, path: string): string {
  return formatAdminURL({ adminRoute, path: path as `/${string}` });
}

/**
 * The frame every Home widget shares: Payload's `card`, a title, an optional
 * link or note at the top right, then the content.
 */
export function WidgetFrame({
  title,
  aside,
  children,
  className,
}: {
  title: string;
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={["card", "kit-widget", className].filter(Boolean).join(" ")}
    >
      <header className="kit-widget__header">
        <h3 className="kit-widget__title">{title}</h3>
        {aside ? <div className="kit-widget__aside">{aside}</div> : null}
      </header>
      {children}
    </section>
  );
}

/** One number: a label, the value, and a short note under it. */
export function StatTile({
  label,
  value,
  note,
  href,
}: {
  label: string;
  value: string;
  note?: string;
  href?: string;
}) {
  const body = (
    <>
      <span className="kit-stat__label">{label}</span>
      <span className="kit-stat__value">{value}</span>
      <span className="kit-stat__note">{note ?? " "}</span>
    </>
  );
  return href ? (
    <Link className="card kit-widget kit-stat" href={href} prefetch={false}>
      {body}
    </Link>
  ) : (
    <div className="card kit-widget kit-stat">{body}</div>
  );
}

/** What a list widget shows when it has nothing to list. */
export function WidgetEmpty({ children }: { children: ReactNode }) {
  return <p className="kit-widget__empty">{children}</p>;
}
