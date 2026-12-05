// GENERATED copy (`pnpm mod sync`) of modules/notes/src/payload/migrations/20261205_030649_mod_notes_notes_settings.ts
// so the local `payload migrate` CLI applies it — do not edit.
import { MigrateDownArgs, MigrateUpArgs, sql } from "@payloadcms/db-postgres";

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "cms"."enum_kit_modules_mod_notes_default_editor_style" AS ENUM('playground', 'editor-ai', 'basic');
  CREATE TYPE "cms"."enum_mod_notes_settings_default_editor_style" AS ENUM('playground', 'editor-ai', 'basic');
  CREATE TYPE "cms"."enum__mod_notes_settings_v_version_default_editor_style" AS ENUM('playground', 'editor-ai', 'basic');
  CREATE TABLE "cms"."mod_notes_settings" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"default_editor_style" "cms"."enum_mod_notes_settings_default_editor_style" DEFAULT 'playground',
  	"allow_public_share_links" boolean DEFAULT true,
  	"updated_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone
  );
  
  CREATE TABLE "cms"."_mod_notes_settings_v" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"version_default_editor_style" "cms"."enum__mod_notes_settings_v_version_default_editor_style" DEFAULT 'playground',
  	"version_allow_public_share_links" boolean DEFAULT true,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "cms"."kit_modules" ADD COLUMN "mod_notes_default_editor_style" "cms"."enum_kit_modules_mod_notes_default_editor_style" DEFAULT 'playground';
  ALTER TABLE "cms"."kit_modules" ADD COLUMN "mod_notes_allow_public_share_links" boolean DEFAULT true;
  CREATE INDEX "_mod_notes_settings_v_created_at_idx" ON "cms"."_mod_notes_settings_v" USING btree ("created_at");
  CREATE INDEX "_mod_notes_settings_v_updated_at_idx" ON "cms"."_mod_notes_settings_v" USING btree ("updated_at");`);
}

export async function down({
  db,
  payload,
  req,
}: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP TABLE "cms"."mod_notes_settings" CASCADE;
  DROP TABLE "cms"."_mod_notes_settings_v" CASCADE;
  ALTER TABLE "cms"."kit_modules" DROP COLUMN "mod_notes_default_editor_style";
  ALTER TABLE "cms"."kit_modules" DROP COLUMN "mod_notes_allow_public_share_links";
  DROP TYPE "cms"."enum_kit_modules_mod_notes_default_editor_style";
  DROP TYPE "cms"."enum_mod_notes_settings_default_editor_style";
  DROP TYPE "cms"."enum__mod_notes_settings_v_version_default_editor_style";`);
}
