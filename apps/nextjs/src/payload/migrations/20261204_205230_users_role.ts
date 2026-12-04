import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "cms"."users" ADD COLUMN IF NOT EXISTS "role" varchar DEFAULT 'member';
  CREATE INDEX IF NOT EXISTS "users_role_idx" ON "cms"."users" USING btree ("role");
  UPDATE "cms"."users" u SET "role" = CASE
      WHEN EXISTS (SELECT 1 FROM "cms"."users_roles" r WHERE r."parent_id" = u."id" AND r."value" = 'admin') THEN 'admin'
      WHEN EXISTS (SELECT 1 FROM "cms"."users_roles" r WHERE r."parent_id" = u."id" AND r."value" = 'editor') THEN 'editor'
      WHEN EXISTS (SELECT 1 FROM "cms"."users_roles" r WHERE r."parent_id" = u."id" AND r."value" = 'author') THEN 'author'
      ELSE 'member' END;`)
  // The database's role (public.kit_user_roles, e.g. the founder's Owner)
  // reaches cms.users through the user mirror (lib/cms/mirror-user.ts).
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP INDEX IF EXISTS "cms"."users_role_idx";
  ALTER TABLE "cms"."users" DROP COLUMN IF EXISTS "role";`)
}
