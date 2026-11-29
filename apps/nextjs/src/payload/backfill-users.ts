/**
 * One-time backfill: mirror existing Supabase users into the Payload `users`
 * collection and give each a default "Free" tag (unless already tagged). New
 * signups are mirrored automatically (see lib/cms/mirror-user.ts); this catches
 * up accounts created before that was in place.
 *
 * Run with `pnpm cms:backfill-users` (needs SUPABASE_SERVICE_ROLE_KEY + the CMS
 * env). Idempotent — safe to re-run.
 */
import { backfillUsers } from "~/lib/cms/backfill-users";

async function main() {
  const { total } = await backfillUsers();
  console.log(`Backfilled ${total} user(s).`);
}

void main()
  .then(() => process.exit(0))
  .catch((err: unknown) => {
    console.error(err);
    process.exit(1);
  });
