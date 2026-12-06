import { MigrateDownArgs, MigrateUpArgs, sql } from "@payloadcms/db-postgres";

// Best-effort teardown for the removed "notes" module's cms tables
// (pnpm mod remove). VERIFY the table list — array/child tables may differ.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  -- dream:contract removes Notes module CMS settings after unbundle (removal PRs never auto-merge)
  DROP TABLE IF EXISTS "cms"."mod_notes_settings" CASCADE;
  DROP TABLE IF EXISTS "cms"."mod_notes_settings_rels" CASCADE;
  DROP TABLE IF EXISTS "cms"."_mod_notes_settings_v" CASCADE;
  DROP TABLE IF EXISTS "cms"."_mod_notes_settings_v_rels" CASCADE;
  `);
}

export async function down(_args: MigrateDownArgs): Promise<void> {
  // Irreversible — restore from a backup if needed.
}
