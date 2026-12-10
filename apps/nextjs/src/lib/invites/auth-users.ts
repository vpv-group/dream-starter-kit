// Server code (service-role client). No `import "server-only"`: the Payload
// config loads it through the Users invite hook, also from the Payload CLI.

import type { User } from "@supabase/supabase-js";

import type { createAdminClient } from "~/lib/supabase/admin";

type AdminClient = ReturnType<typeof createAdminClient>;

export async function getAuthUserById(
  admin: AdminClient,
  id: string,
): Promise<User | null> {
  const { data, error } = await admin.auth.admin.getUserById(id);
  return error ? null : data.user;
}

/**
 * Look an auth user up by email via the admin API. Paged scan — O(users),
 * fine at starter-kit scale; swap for a `profiles` email mirror if it ever
 * matters.
 */
export async function findAuthUserByEmail(
  admin: AdminClient,
  email: string,
): Promise<User | null> {
  const target = email.toLowerCase();
  const perPage = 200;
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({
      page,
      perPage,
    });
    if (error) throw new Error(error.message);
    const match = data.users.find((u) => u.email?.toLowerCase() === target);
    if (match) return match;
    if (data.users.length < perPage) return null;
  }
}
