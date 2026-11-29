import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TYPE "cms"."enum_payload_query_presets_related_collection" ADD VALUE 'categories' BEFORE 'community-posts';
  ALTER TYPE "cms"."enum_payload_query_presets_related_collection" ADD VALUE 'tags' BEFORE 'community-posts';
  ALTER TYPE "cms"."enum_payload_query_presets_related_collection" ADD VALUE 'space-groups' BEFORE 'community-posts';
  ALTER TYPE "cms"."enum_payload_query_presets_related_collection" ADD VALUE 'feed-tokens' BEFORE 'notifications';
  ALTER TYPE "cms"."enum_payload_query_presets_related_collection" ADD VALUE 'kit-modules' BEFORE 'payload-jobs';
  ALTER TYPE "cms"."enum_payload_query_presets_related_collection" ADD VALUE 'forms' BEFORE 'payload-jobs';`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "cms"."payload_query_presets" ALTER COLUMN "related_collection" SET DATA TYPE text;
  DROP TYPE "cms"."enum_payload_query_presets_related_collection";
  CREATE TYPE "cms"."enum_payload_query_presets_related_collection" AS ENUM('media', 'posts', 'videos', 'audio', 'photos', 'series', 'lessons', 'locations', 'events', 'community-posts', 'comments', 'reviews', 'reports', 'users', 'enrollments', 'notifications', 'banners', 'pages', 'legal', 'payload-jobs');
  ALTER TABLE "cms"."payload_query_presets" ALTER COLUMN "related_collection" SET DATA TYPE "cms"."enum_payload_query_presets_related_collection" USING "related_collection"::"cms"."enum_payload_query_presets_related_collection";`)
}
