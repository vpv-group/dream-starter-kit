import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "cms"."dream_site" ADD COLUMN "site_kind" varchar;
  ALTER TABLE "cms"."dream_site" ADD COLUMN "license_source" varchar;
  ALTER TABLE "cms"."dream_site" ADD COLUMN "license_until" timestamp(3) with time zone;
  ALTER TABLE "cms"."dream_site" ADD COLUMN "production_domain" varchar;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "cms"."dream_site" DROP COLUMN "site_kind";
  ALTER TABLE "cms"."dream_site" DROP COLUMN "license_source";
  ALTER TABLE "cms"."dream_site" DROP COLUMN "license_until";
  ALTER TABLE "cms"."dream_site" DROP COLUMN "production_domain";`)
}
