import type { AdminViewServerProps } from "payload";
import type { ReactNode } from "react";
import { DefaultTemplate } from "@payloadcms/next/templates";
import { Gutter, Link, Pill, SetStepNav } from "@payloadcms/ui";
import { formatAdminURL } from "payload/shared";

import { SettingsActionsMenu } from "./SettingsActionsMenu";

import "./settings.css";

type PillStyle = "success" | "warning" | "error" | "light-gray";

/**
 * The frame the kit's own admin pages share (All Settings, Connections, a
 * module's page): Payload's template, a breadcrumb, a title and a line under
 * it.
 */
export function SettingsShell({
  view,
  crumbs,
  title,
  description,
  titleAside,
  actions,
  children,
}: {
  view: AdminViewServerProps;
  /** Breadcrumb after the home icon. The last one is the page (no link). */
  crumbs: { label: string; path?: string }[];
  title: string;
  description?: string;
  /** Pills next to the title. */
  titleAside?: ReactNode;
  /** Buttons at the top right. */
  actions?: ReactNode;
  children: ReactNode;
}) {
  const { initPageResult, params, searchParams } = view;
  const { req, permissions, locale, visibleEntities } = initPageResult;
  const adminRoute = req.payload.config.routes.admin;
  return (
    <DefaultTemplate
      i18n={req.i18n}
      locale={locale}
      params={params}
      payload={req.payload}
      permissions={permissions}
      req={req}
      searchParams={searchParams}
      user={req.user ?? undefined}
      viewActions={req.payload.config.admin.components.actions}
      visibleEntities={visibleEntities}
    >
      <SetStepNav
        nav={crumbs.map((crumb) => ({
          label: crumb.label,
          url: crumb.path
            ? formatAdminURL({ adminRoute, path: crumb.path as `/${string}` })
            : undefined,
        }))}
      />
      <Gutter className="kit-settings">
        <header className="kit-settings__header">
          <div className="kit-settings__title">
            <h1>{title}</h1>
            {titleAside}
            {actions ? (
              <SettingsActionsMenu>{actions}</SettingsActionsMenu>
            ) : null}
          </div>
          {actions ? (
            <div className="kit-settings__actions">{actions}</div>
          ) : null}
          {description ? <p>{description}</p> : null}
        </header>
        {children}
      </Gutter>
    </DefaultTemplate>
  );
}

/** A titled group of cards. */
export function CardGroup({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="kit-settings__group">
      <h2>{title}</h2>
      <div className="kit-settings__cards">{children}</div>
    </section>
  );
}

/** One thing to open: a name, a line about it, and its state as pills. */
export function SettingsCard({
  href,
  title,
  line,
  pills = [],
}: {
  href: string;
  title: string;
  line?: string;
  pills?: { label: string; style: PillStyle }[];
}) {
  return (
    <Link className="card kit-settings-card" href={href} prefetch={false}>
      <span className="kit-settings-card__title">{title}</span>
      {line ? <span className="kit-settings-card__line">{line}</span> : null}
      {pills.length > 0 ? (
        <span className="kit-settings-card__pills">
          {pills.map((pill) => (
            <Pill key={pill.label} pillStyle={pill.style} size="small">
              {pill.label}
            </Pill>
          ))}
        </span>
      ) : null}
    </Link>
  );
}
