import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TYPE "cms"."enum_nav_items_audience" ADD VALUE IF NOT EXISTS 'partners';
  ALTER TYPE "cms"."enum_nav_items_audience" ADD VALUE IF NOT EXISTS 'staff_partners';`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "cms"."nav_items" ALTER COLUMN "audience" SET DATA TYPE text;
  ALTER TABLE "cms"."nav_items" ALTER COLUMN "audience" SET DEFAULT 'everyone'::text;
  DROP TYPE "cms"."enum_nav_items_audience";
  CREATE TYPE "cms"."enum_nav_items_audience" AS ENUM('everyone', 'staff', 'members');
  ALTER TABLE "cms"."nav_items" ALTER COLUMN "audience" SET DEFAULT 'everyone'::"cms"."enum_nav_items_audience";
  ALTER TABLE "cms"."nav_items" ALTER COLUMN "audience" SET DATA TYPE "cms"."enum_nav_items_audience" USING "audience"::"cms"."enum_nav_items_audience";`)
}
