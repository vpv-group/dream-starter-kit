import type { AdminViewServerProps } from "payload";
import { notFound } from "next/navigation";
import { DefaultTemplate } from "@payloadcms/next/templates";
import { Gutter, SetStepNav, ViewDescription } from "@payloadcms/ui";
import { formatAdminURL } from "payload/shared";

import { FamilyTabs } from "../family/FamilyTabs";
import { NativeNavigationEditor } from "./NativeNavigationEditor";

/**
 * /admin/navigation/app — Navigation → **iOS & Android App**: the native tab
 * bar editor (the `native-navigation` global), as the second tab of the
 * Navigation family. The first tab is the Navigation list (the web app menu).
 * Staff only; the editor saves through the global's own REST routes, which
 * check access again.
 */
export function AppNavigationView({
  initPageResult,
  params,
  searchParams,
}: AdminViewServerProps) {
  const { req, permissions, locale, visibleEntities } = initPageResult;
  if (!permissions.globals?.["native-navigation"]?.update) notFound();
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
        nav={[
          {
            label: "Navigation",
            url: formatAdminURL({
              adminRoute,
              path: "/collections/nav-items",
            }),
          },
          { label: "iOS & Android App" },
        ]}
      />
      <Gutter>
        <header className="kit-family-page__header">
          <h1>Navigation</h1>
          <ViewDescription description="The app menus. New modules add their entries here automatically on install." />
          <FamilyTabs family="navigation" />
        </header>
        <NativeNavigationEditor />
      </Gutter>
    </DefaultTemplate>
  );
}
