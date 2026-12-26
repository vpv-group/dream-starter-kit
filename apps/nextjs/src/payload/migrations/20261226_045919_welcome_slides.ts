import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "cms"."enum_onboarding_layout" AS ENUM('brand', 'picture');
  ALTER TABLE "cms"."onboarding" ADD COLUMN "layout" "cms"."enum_onboarding_layout" DEFAULT 'brand' NOT NULL;
  ALTER TABLE "cms"."onboarding" ADD COLUMN "picture_label" varchar;
  ALTER TABLE "cms"."onboarding" ADD COLUMN "highlight" varchar;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "cms"."onboarding" DROP COLUMN "layout";
  ALTER TABLE "cms"."onboarding" DROP COLUMN "picture_label";
  ALTER TABLE "cms"."onboarding" DROP COLUMN "highlight";
  DROP TYPE "cms"."enum_onboarding_layout";`)
}
