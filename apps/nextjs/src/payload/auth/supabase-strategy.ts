import type { AuthStrategy } from "payload";

import {
  CORE_PERMISSIONS,
  levelAllows,
  toPermissionMap,
} from "@acme/mod-kit/permissions";

import { withCmsSchemaHeal } from "~/lib/cms/ensure-schema";
import { createClient } from "~/lib/supabase/server";
import { legacyRolesForRole } from "../access/roles";

/**
 * Supabase -> Payload SSO bridge.
 *
 * Payload authenticates every CMS request from the caller's existing **Supabase**
 * session — there is no separate Payload login or `payload-token`. This runs in the
 * Next.js server (NOT as the least-privilege `payload_cms` DB role): it reads the
 * Supabase session + `profiles.is_staff` via the normal Supabase client (anon key +
 * the user's own JWT, RLS read-own), and provisions the `cms.users` row via Payload's
 * Local API. So the kit's schema isolation (payload_cms touches only `cms`) holds.
 *
 * Authorization is default-deny: only app users flagged `is_staff` (which follows
 * their role's kind — Roles & Permissions, docs/ROLES.md) AND holding
 * `admin.access` are mapped to a Payload user. Partners and members never are.
 * The person's role and permission map are loaded here, once per request, and
 * ride on `req.user` (`role`, `_roleKind`, `_permissions`) for the access
 * helpers in payload/access.
 */
export const SUPABASE_STRATEGY_NAME = "supabase";

export const supabaseStrategy: AuthStrategy = {
  name: SUPABASE_STRATEGY_NAME,
  authenticate: async ({ payload }) => {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { user: null };

    // Authorization gate: only staff app users may enter the CMS.
    const [{ data: profile }, { data: role }, { data: kind }, { data: perms }] =
      await Promise.all([
        supabase.from("profiles").select("is_staff").eq("id", user.id).single(),
        supabase.rpc("caller_role"),
        supabase.rpc("caller_role_kind"),
        supabase.rpc("my_permissions"),
      ]);
    if (!profile?.is_staff || kind !== "staff") return { user: null };
    const permissions = toPermissionMap(perms);
    if (!levelAllows(permissions[CORE_PERMISSIONS.adminAccess], "all")) {
      return { user: null };
    }

    const findBySupabaseId = async () => {
      // `trash: true` includes soft-deleted rows: a trashed user must be
      // rejected (not silently re-created, which would trip the unique
      // supabaseUserId constraint).
      const { docs } = await payload.find({
        collection: "users",
        where: { supabaseUserId: { equals: user.id } },
        limit: 1,
        trash: true,
        overrideAccess: true,
      });
      return docs[0];
    };

    // JIT-provision the cms.users row, keyed by the stable Supabase user id.
    // This is the first cms.* query of every /admin and /cms-api request, so it
    // carries the schema self-heal: if the cms tables are gone (database reset
    // while the server was up), the committed Payload migrations are applied
    // and the query retried (lib/cms/ensure-schema.ts).
    let cmsUser = await withCmsSchemaHeal(payload, findBySupabaseId);
    if (!cmsUser) {
      const name =
        (user.user_metadata.display_name as string | undefined) ??
        (user.user_metadata.name as string | undefined) ??
        user.email?.split("@")[0];
      try {
        cmsUser = await payload.create({
          collection: "users",
          data: {
            supabaseUserId: user.id,
            email: user.email ?? `${user.id}@users.noreply.local`,
            name,
            role: role ?? "admin",
            roles: legacyRolesForRole(role ?? "admin"),
          },
          overrideAccess: true,
        });
      } catch {
        // Lost a concurrent create race (unique supabaseUserId) — re-find.
        cmsUser = await findBySupabaseId();
      }
    }
    if (!cmsUser) return { user: null };

    // Soft-deleted (trashed) users are locked out until restored from the
    // admin Trash view — even if their profile is still flagged staff.
    if (cmsUser.deletedAt) return { user: null };

    return {
      user: {
        ...cmsUser,
        // The database's role wins over a stale CMS copy.
        role: role ?? cmsUser.role,
        _roleKind: "staff",
        _permissions: permissions,
        collection: "users" as const,
      },
    };
  },
};
