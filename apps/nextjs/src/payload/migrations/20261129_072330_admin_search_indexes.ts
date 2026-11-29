import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE INDEX "posts_title_idx" ON "cms"."posts" USING btree ("title");
  CREATE INDEX "_posts_v_version_version_title_idx" ON "cms"."_posts_v" USING btree ("version_title");
  CREATE INDEX "videos_title_idx" ON "cms"."videos" USING btree ("title");
  CREATE INDEX "_videos_v_version_version_title_idx" ON "cms"."_videos_v" USING btree ("version_title");
  CREATE INDEX "audio_title_idx" ON "cms"."audio" USING btree ("title");
  CREATE INDEX "photos_title_idx" ON "cms"."photos" USING btree ("title");
  CREATE INDEX "locations_name_idx" ON "cms"."locations" USING btree ("name");
  CREATE INDEX "_locations_v_version_version_name_idx" ON "cms"."_locations_v" USING btree ("version_name");
  CREATE INDEX "events_title_idx" ON "cms"."events" USING btree ("title");
  CREATE INDEX "_events_v_version_version_title_idx" ON "cms"."_events_v" USING btree ("version_title");
  CREATE INDEX "reviews_title_idx" ON "cms"."reviews" USING btree ("title");
  CREATE INDEX "users_display_name_idx" ON "cms"."users" USING btree ("display_name");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP INDEX "cms"."posts_title_idx";
  DROP INDEX "cms"."_posts_v_version_version_title_idx";
  DROP INDEX "cms"."videos_title_idx";
  DROP INDEX "cms"."_videos_v_version_version_title_idx";
  DROP INDEX "cms"."audio_title_idx";
  DROP INDEX "cms"."photos_title_idx";
  DROP INDEX "cms"."locations_name_idx";
  DROP INDEX "cms"."_locations_v_version_version_name_idx";
  DROP INDEX "cms"."events_title_idx";
  DROP INDEX "cms"."_events_v_version_version_title_idx";
  DROP INDEX "cms"."reviews_title_idx";
  DROP INDEX "cms"."users_display_name_idx";`)
}
