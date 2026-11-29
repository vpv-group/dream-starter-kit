import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TYPE "cms"."enum_reports_resolution" ADD VALUE 'suspended' BEFORE 'banned';
  ALTER TABLE "cms"."site_settings" ADD COLUMN "community_comments_need_approval" boolean DEFAULT false;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "cms"."reports" ALTER COLUMN "resolution" SET DATA TYPE text;
  ALTER TABLE "cms"."reports" ALTER COLUMN "resolution" SET DEFAULT 'none'::text;
  DROP TYPE "cms"."enum_reports_resolution";
  CREATE TYPE "cms"."enum_reports_resolution" AS ENUM('none', 'hidden', 'deleted', 'warned', 'banned');
  ALTER TABLE "cms"."reports" ALTER COLUMN "resolution" SET DEFAULT 'none'::"cms"."enum_reports_resolution";
  ALTER TABLE "cms"."reports" ALTER COLUMN "resolution" SET DATA TYPE "cms"."enum_reports_resolution" USING "resolution"::"cms"."enum_reports_resolution";
  ALTER TABLE "cms"."site_settings" DROP COLUMN "community_comments_need_approval";`)
}
