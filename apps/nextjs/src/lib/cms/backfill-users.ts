import "server-only";

import { ensureBillingTags, ensureCmsUser } from "~/lib/cms/mirror-user";
import { createAdminClient } from "~/lib/supabase/admin";

/**
 * Mirror every Supabase user into `cms.users` (and their billing tags):
 * the catch-up for accounts made before the mirror existed, or when a
 * mirror call was missed. Idempotent. Used by `pnpm cms:backfill-users`
 * and by Users → ⋯ → Backfill Users in /admin.
 */
export async function backfillUsers(): Promise<{ total: number }> {
  const admin = createAdminClient();
  const perPage = 200;
  let total = 0;
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
    if (error) throw new Error(error.message);
    for (const user of data.users) {
      await ensureCmsUser({
        id: user.id,
        email: user.email,
        name:
          (user.user_metadata.display_name as string | undefined) ??
          (user.user_metadata.name as string | undefined),
        metadata: user.user_metadata,
      });
      await ensureBillingTags(user.id);
      total++;
    }
    if (data.users.length < perPage) break;
  }
  return { total };
}
