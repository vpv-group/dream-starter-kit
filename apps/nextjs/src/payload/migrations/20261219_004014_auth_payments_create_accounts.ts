import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "cms"."authentication_settings" ADD COLUMN "payments_create_accounts" boolean DEFAULT true;
  ALTER TABLE "cms"."_authentication_settings_v" ADD COLUMN "version_payments_create_accounts" boolean DEFAULT true;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "cms"."authentication_settings" DROP COLUMN "payments_create_accounts";
  ALTER TABLE "cms"."_authentication_settings_v" DROP COLUMN "version_payments_create_accounts";`)
}
