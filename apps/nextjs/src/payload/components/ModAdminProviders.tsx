"use client";

import type { ReactNode } from "react";
import { useState } from "react";

import { SupabaseProvider } from "@acme/api";
import { ModDashboardCatalogProvider } from "@acme/mod-kit/react";

import { createClient } from "~/lib/supabase/client";
import { modDashboardCatalog } from "~/mod/registry.data.generated";

// Only the widgets that can show on the web dashboard can be placed in its
// staff default.
const webWidgets = modDashboardCatalog.filter((w) =>
  w.platforms.includes("web"),
);

/**
 * /admin provider for module settings components (manifest
 * `admin.settingsComponent`): the same Supabase client + react-query setup
 * the app uses, so a module's hooks work on its page in /admin. The admin
 * user is signed in to Supabase already (CMS auth is SSO from the session).
 * Also hands the dashboard widget catalog to the dashboard module's staff
 * default editor.
 */
export function ModAdminProviders({ children }: { children: ReactNode }) {
  const [client] = useState(() => createClient());
  return (
    <SupabaseProvider client={client}>
      <ModDashboardCatalogProvider widgets={webWidgets}>
        {children}
      </ModDashboardCatalogProvider>
    </SupabaseProvider>
  );
}
