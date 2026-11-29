// GENERATED copy (`pnpm mod sync`) of modules/docs/src/payload/migrations/20261129_072335_mod_docs_title_index.ts
// so the local `payload migrate` CLI applies it — do not edit.
import { MigrateDownArgs, MigrateUpArgs, sql } from "@payloadcms/db-postgres";

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE INDEX "mod_docs_pages_title_idx" ON "cms"."mod_docs_pages" USING btree ("title");
  CREATE INDEX "_mod_docs_pages_v_version_version_title_idx" ON "cms"."_mod_docs_pages_v" USING btree ("version_title");`);
}

export async function down({
  db,
  payload,
  req,
}: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP INDEX "cms"."mod_docs_pages_title_idx";
  DROP INDEX "cms"."_mod_docs_pages_v_version_version_title_idx";`);
}
