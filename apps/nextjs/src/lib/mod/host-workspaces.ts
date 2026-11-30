import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@acme/api";
import type { ModHostWorkspaces } from "@acme/mod-kit/server";

import {
  InviteError,
  inviteToWorkspace,
} from "~/lib/workspaces/invite-service";

/**
 * `ctx.host.workspaces` for one module route call: the kit's workspace
 * functions as the route's user. The SQL decides who may do what (staff for
 * create and owner invites; owners/admins or staff for the rest), exactly as
 * in the app's own screens — modules get no extra rights.
 */
export function hostWorkspacesFor(
  supabase: SupabaseClient<Database>,
  userId: string,
): ModHostWorkspaces {
  return {
    async create({ name, slug }) {
      const { data, error } = await supabase.rpc("staff_create_workspace", {
        _name: name,
        _slug: slug?.trim() ? slug : undefined,
      });
      if (error) throw new Error(error.message);
      return { id: data.id, name: data.name, slug: data.slug };
    },
    async invite({ orgId, emails, role }) {
      try {
        return await inviteToWorkspace(supabase, userId, {
          orgId,
          emails,
          role,
        });
      } catch (error) {
        if (error instanceof InviteError) {
          throw new Error(error.code, { cause: error });
        }
        throw error;
      }
    },
    async setRole({ orgId, userId: member, role }) {
      const { error } = await supabase.rpc("set_workspace_member_role", {
        _org: orgId,
        _user: member,
        _role: role,
      });
      if (error) throw new Error(error.message);
    },
  };
}
