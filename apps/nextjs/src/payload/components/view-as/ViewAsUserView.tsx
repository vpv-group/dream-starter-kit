import type { AdminViewServerProps } from "payload";
import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { Banner, Button, Pill } from "@payloadcms/ui";
import { formatAdminURL } from "payload/shared";

import type { MemberView } from "~/lib/admin/view-as";
import { nameOr } from "~/lib/admin/ai-agents";
import { isAdminUser } from "~/lib/admin/provider-utils";
import { timeAgo } from "~/lib/admin/relative-time";
import { auditMemberView, loadMemberView } from "~/lib/admin/view-as";
import { billingServices } from "~/lib/mod/billing";
import { createAdminClient } from "~/lib/supabase/admin";
import { hasStaffRole } from "~/payload/access";
import { SettingsShell } from "../settings/SettingsShell";

import "./view-as.css";

const ACCOUNT_STATUS: Record<string, string> = {
  active: "Active",
  invited: "Invited",
  suspended: "Suspended",
  banned: "Banned",
};

const STATUS_LABEL: Record<string, string> = {
  pending: "Pending",
  approved: "Approved",
  spam: "Hidden",
};

function Row({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="kit-view-as__row">
      <dt>{label}</dt>
      <dd>{value ?? "—"}</dd>
    </div>
  );
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="card kit-view-as__panel">
      <h2>{title}</h2>
      {children}
    </section>
  );
}

const when = (iso: string | null, now: Date) =>
  iso ? (
    <span title={new Date(iso).toLocaleString()}>
      {timeAgo(new Date(iso), now)}
    </span>
  ) : null;

/**
 * /admin/view-as/:id — Users → ⋯ → **View as User** (PLAN §11.27, read-only):
 * what one member sees in the app, for support. Admins only, member
 * accounts only. It never signs in as the member and changes nothing; the
 * data is read on the server, and each view is written to the audit log.
 * Plan and billing details stay in billing's own support view (linked).
 */
export async function ViewAsUserView(view: AdminViewServerProps) {
  const { req } = view.initPageResult;
  if (!isAdminUser(req.user)) notFound();
  const adminRoute = req.payload.config.routes.admin;
  const id = (view.params?.segments as string[] | undefined)?.[1];
  if (!id) notFound();

  const doc = await req.payload
    .findByID({
      collection: "users",
      id,
      depth: 0,
      req,
      overrideAccess: false,
    })
    .catch(() => null);
  if (!doc) notFound();

  const name = nameOr(
    (doc as { displayName?: string | null }).displayName,
    nameOr(doc.email, "This member"),
  );
  const userPath = formatAdminURL({
    adminRoute,
    path: `/collections/users/${String(doc.id)}`,
  });
  const shell = (children: ReactNode) => (
    <SettingsShell
      crumbs={[
        {
          label: "Users",
          path: "/collections/users",
        },
        { label: name, path: `/collections/users/${String(doc.id)}` },
        { label: "View as User" },
      ]}
      title={`Viewing as ${name}`}
      titleAside={
        <Pill pillStyle="light-gray" size="small">
          Read-only
        </Pill>
      }
      view={view}
    >
      {children}
    </SettingsShell>
  );

  if (hasStaffRole(doc.roles)) {
    return shell(
      <p className="kit-settings__empty">
        This is a staff account. View as User is for member accounts only.
      </p>,
    );
  }
  if (!doc.supabaseUserId) {
    return shell(
      <p className="kit-settings__empty">
        This user hasn't signed in to the app yet, so there's nothing to show.
      </p>,
    );
  }

  const admin = createAdminClient();
  const [member, comments, posts, enrollments, billing] = await Promise.all([
    loadMemberView(admin, doc.supabaseUserId),
    req.payload.find({
      collection: "comments",
      where: { author: { equals: doc.id } },
      sort: "-createdAt",
      limit: 5,
      depth: 0,
      req,
      overrideAccess: false,
    }),
    req.payload.count({
      collection: "community-posts",
      where: { author: { equals: doc.id } },
      req,
      overrideAccess: false,
    }),
    req.payload.count({
      collection: "enrollments",
      where: { user: { equals: doc.id } },
      req,
      overrideAccess: false,
    }),
    billingServices(),
  ]);
  const actor = (req.user as { supabaseUserId?: string | null } | null)
    ?.supabaseUserId;
  if (actor) await auditMemberView(admin, actor, doc.supabaseUserId);

  const now = new Date();
  return shell(
    <>
      <Banner type="info">
        You&apos;re seeing what {name} sees in the app. Nothing here signs in as
        them or changes their account, and opening this page is logged.
      </Banner>
      <div className="kit-view-as">
        <Panel title="Account">
          <dl>
            <Row label="Email" value={member.profile?.email ?? doc.email} />
            <Row
              label="Phone"
              value={
                member.profile?.phone &&
                `${member.profile.phone} (${member.profile.phoneVerified ? "verified" : "not verified"})`
              }
            />
            <Row
              label="Account Status"
              value={
                ACCOUNT_STATUS[
                  (doc as { memberStatus?: string | null }).memberStatus ??
                    "active"
                ] ?? "Active"
              }
            />
            <Row label="Signed Up" value={when(member.signedUpAt, now)} />
            <Row
              label="Last Signed In"
              value={when(member.lastSignInAt, now)}
            />
          </dl>
        </Panel>

        <Panel title="Profile">
          <dl>
            <Row label="Display Name" value={member.profile?.displayName} />
            <Row label="Title" value={member.profile?.title} />
            <Row
              label="Headline"
              value={(doc as { headline?: string | null }).headline}
            />
          </dl>
        </Panel>

        <Panel title="Tags">
          <TagList tags={member.tags} />
        </Panel>

        <Panel title="Workspaces">
          {member.workspaces.length === 0 ? (
            <p className="kit-view-as__muted">Not in a workspace.</p>
          ) : (
            <ul className="kit-view-as__list">
              {member.workspaces.map((w) => (
                <li key={`${w.name}:${w.role}`}>
                  {w.name}{" "}
                  <span className="kit-view-as__muted">· {w.role}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Activity">
          <dl>
            <Row
              label="Saved Items"
              value={<Favorites favorites={member.favorites} />}
            />
            <Row
              label="Community Posts"
              value={posts.totalDocs.toLocaleString("en-US")}
            />
            <Row
              label="Enrollments"
              value={enrollments.totalDocs.toLocaleString("en-US")}
            />
          </dl>
          <h3>Latest Comments</h3>
          {comments.docs.length === 0 ? (
            <p className="kit-view-as__muted">No comments yet.</p>
          ) : (
            <ul className="kit-view-as__list">
              {comments.docs.map((c) => (
                <li key={String(c.id)}>
                  <span className="kit-view-as__excerpt">{c.body}</span>{" "}
                  <Pill size="small">{STATUS_LABEL[c.status] ?? c.status}</Pill>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        {billing ? (
          <Panel title="Plan and Billing">
            <p className="kit-view-as__muted">
              Their plan, invoices and no-charge grants are in billing&apos;s
              support view.
            </p>
            <Button
              buttonStyle="secondary"
              el="anchor"
              newTab
              size="small"
              url={`/billing?account=user:${doc.supabaseUserId}`}
            >
              Open Billing Support View
            </Button>
          </Panel>
        ) : null}
      </div>
      <p className="kit-view-as__back">
        <a href={userPath}>Back to {name}&apos;s user page</a>
      </p>
    </>,
  );
}

function TagList({ tags }: { tags: MemberView["tags"] }) {
  if (tags.length === 0) {
    return <p className="kit-view-as__muted">No tags.</p>;
  }
  return (
    <div className="kit-view-as__tags">
      {tags.map((tag) => (
        <Pill key={tag.name} size="small">
          {tag.name}
        </Pill>
      ))}
    </div>
  );
}

function Favorites({ favorites }: { favorites: MemberView["favorites"] }) {
  if (favorites.total === 0) return <>None</>;
  return (
    <>
      {favorites.total.toLocaleString("en-US")}{" "}
      <span className="kit-view-as__muted">
        (
        {favorites.byCollection
          .map((f) => `${f.collection} ${f.count.toLocaleString("en-US")}`)
          .join(", ")}
        )
      </span>
    </>
  );
}
