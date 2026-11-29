"use client";

import Link from "next/link";
import { Pill, useConfig } from "@payloadcms/ui";
import { formatAdminURL } from "payload/shared";

import { useReportTarget } from "./use-report-target";

import "./moderation.css";

/**
 * Reports → side panel **Reported Content** (a UI field): what was reported,
 * who wrote it, whether it is already in the Trash, a link to open it, and
 * how many reports it has in all.
 */
export function ReportTarget() {
  const target = useReportTarget();
  const {
    config: {
      routes: { admin: adminRoute },
    },
  } = useConfig();
  if (!target) return null;

  const href = formatAdminURL({
    adminRoute,
    path: `/collections/${target.collection}/${target.id}`,
  });
  const others = target.reportCount != null ? target.reportCount - 1 : null;

  return (
    <div className="kit-report-target field-type">
      <div className="kit-report-target__label">Reported Content</div>
      <div className="kit-report-target__card">
        <div className="kit-report-target__head">
          <span className="kit-report-target__noun">
            {target.noun === "comment" ? "Comment" : "Community Post"}
          </span>
          {target.inTrash ? <Pill size="small">In Trash</Pill> : null}
        </div>
        {target.excerpt ? (
          <p className="kit-report-target__excerpt">{target.excerpt}</p>
        ) : null}
        {target.authorName ? (
          <p className="kit-report-target__meta">By {target.authorName}</p>
        ) : null}
        {others != null ? (
          <p className="kit-report-target__meta">
            {others === 0
              ? "No other reports on this content."
              : `${others.toLocaleString("en-US")} other ${
                  others === 1 ? "report" : "reports"
                } on this content.`}
          </p>
        ) : null}
        <div className="kit-report-target__links">
          {target.inTrash ? null : (
            <Link className="kit-report-target__link" href={href}>
              Open {target.noun === "comment" ? "Comment" : "Post"}
            </Link>
          )}
          {target.authorId ? (
            <Link
              className="kit-report-target__link"
              href={formatAdminURL({
                adminRoute,
                path: `/collections/users/${target.authorId}`,
              })}
            >
              View Profile
            </Link>
          ) : null}
        </div>
      </div>
    </div>
  );
}
