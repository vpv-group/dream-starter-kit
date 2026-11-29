// GENERATED copy (`pnpm mod sync`) of modules/chat/src/payload/migrations/20261129_174610_mod_chat_knowledge_paywall.ts
// so the local `payload migrate` CLI applies it — do not edit.
import { MigrateDownArgs, MigrateUpArgs, sql } from "@payloadcms/db-postgres";

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "cms"."enum_kit_modules_mod_chat_paywall_hard_requires" AS ENUM('premium', 'members');
  CREATE TYPE "cms"."enum_kit_modules_mod_chat_paywall_gated_answer" AS ENUM('summary', 'title');
  CREATE TYPE "cms"."enum_kit_modules_mod_chat_paywall_metered_period" AS ENUM('day', 'week', 'month', 'year', 'lifetime');
  CREATE TYPE "cms"."enum_mod_chat_settings_paywall_hard_requires" AS ENUM('premium', 'members');
  CREATE TYPE "cms"."enum_mod_chat_settings_paywall_gated_answer" AS ENUM('summary', 'title');
  CREATE TYPE "cms"."enum_mod_chat_settings_paywall_metered_period" AS ENUM('day', 'week', 'month', 'year', 'lifetime');
  CREATE TYPE "cms"."enum__mod_chat_settings_v_version_paywall_hard_requires" AS ENUM('premium', 'members');
  CREATE TYPE "cms"."enum__mod_chat_settings_v_version_paywall_gated_answer" AS ENUM('summary', 'title');
  CREATE TYPE "cms"."enum__mod_chat_settings_v_version_paywall_metered_period" AS ENUM('day', 'week', 'month', 'year', 'lifetime');
  CREATE TABLE "cms"."kit_modules_mod_chat_models" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"model" varchar,
  	"name" varchar,
  	"description" varchar
  );
  
  CREATE TABLE "cms"."kit_modules_mod_chat_knowledge_sources" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"collection" varchar,
  	"label" varchar,
  	"url_pattern" varchar
  );
  
  CREATE TABLE "cms"."mod_chat_settings_models" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"model" varchar NOT NULL,
  	"name" varchar NOT NULL,
  	"description" varchar
  );
  
  CREATE TABLE "cms"."mod_chat_settings_knowledge_sources" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"collection" varchar NOT NULL,
  	"label" varchar,
  	"url_pattern" varchar
  );
  
  CREATE TABLE "cms"."_mod_chat_settings_v_version_models" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"model" varchar NOT NULL,
  	"name" varchar NOT NULL,
  	"description" varchar,
  	"_uuid" varchar
  );
  
  CREATE TABLE "cms"."_mod_chat_settings_v_version_knowledge_sources" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"collection" varchar NOT NULL,
  	"label" varchar,
  	"url_pattern" varchar,
  	"_uuid" varchar
  );
  
  ALTER TABLE "cms"."kit_modules" ADD COLUMN "mod_chat_default_model" varchar DEFAULT 'anthropic/claude-sonnet-5.5';
  ALTER TABLE "cms"."kit_modules" ADD COLUMN "mod_chat_knowledge_enabled" boolean DEFAULT false;
  ALTER TABLE "cms"."kit_modules" ADD COLUMN "mod_chat_knowledge_max_passages" numeric DEFAULT 6;
  ALTER TABLE "cms"."kit_modules" ADD COLUMN "mod_chat_knowledge_min_similarity" numeric DEFAULT 0.3;
  ALTER TABLE "cms"."kit_modules" ADD COLUMN "mod_chat_paywall_hard_enabled" boolean DEFAULT false;
  ALTER TABLE "cms"."kit_modules" ADD COLUMN "mod_chat_paywall_hard_requires" "cms"."enum_kit_modules_mod_chat_paywall_hard_requires" DEFAULT 'premium';
  ALTER TABLE "cms"."kit_modules" ADD COLUMN "mod_chat_paywall_soft_enabled" boolean DEFAULT true;
  ALTER TABLE "cms"."kit_modules" ADD COLUMN "mod_chat_paywall_gated_answer" "cms"."enum_kit_modules_mod_chat_paywall_gated_answer" DEFAULT 'summary';
  ALTER TABLE "cms"."kit_modules" ADD COLUMN "mod_chat_paywall_metered_enabled" boolean DEFAULT false;
  ALTER TABLE "cms"."kit_modules" ADD COLUMN "mod_chat_paywall_metered_limit" numeric DEFAULT 10;
  ALTER TABLE "cms"."kit_modules" ADD COLUMN "mod_chat_paywall_metered_period" "cms"."enum_kit_modules_mod_chat_paywall_metered_period" DEFAULT 'month';
  ALTER TABLE "cms"."kit_modules" ADD COLUMN "mod_chat_paywall_blocked_message" varchar DEFAULT 'You''ve reached the free limit for the chat. Upgrade to keep chatting.';
  ALTER TABLE "cms"."kit_modules" ADD COLUMN "mod_chat_paywall_cta_label" varchar DEFAULT 'Upgrade';
  ALTER TABLE "cms"."kit_modules" ADD COLUMN "mod_chat_paywall_cta_url" varchar DEFAULT '/pricing';
  ALTER TABLE "cms"."kit_modules" ADD COLUMN "mod_chat_disallow_prompt_training" boolean DEFAULT true;
  ALTER TABLE "cms"."kit_modules" ADD COLUMN "mod_chat_zero_data_retention" boolean DEFAULT false;
  ALTER TABLE "cms"."mod_chat_settings" ADD COLUMN "default_model" varchar DEFAULT 'anthropic/claude-sonnet-5.5';
  ALTER TABLE "cms"."mod_chat_settings" ADD COLUMN "knowledge_enabled" boolean DEFAULT false;
  ALTER TABLE "cms"."mod_chat_settings" ADD COLUMN "knowledge_max_passages" numeric DEFAULT 6;
  ALTER TABLE "cms"."mod_chat_settings" ADD COLUMN "knowledge_min_similarity" numeric DEFAULT 0.3;
  ALTER TABLE "cms"."mod_chat_settings" ADD COLUMN "paywall_hard_enabled" boolean DEFAULT false;
  ALTER TABLE "cms"."mod_chat_settings" ADD COLUMN "paywall_hard_requires" "cms"."enum_mod_chat_settings_paywall_hard_requires" DEFAULT 'premium';
  ALTER TABLE "cms"."mod_chat_settings" ADD COLUMN "paywall_soft_enabled" boolean DEFAULT true;
  ALTER TABLE "cms"."mod_chat_settings" ADD COLUMN "paywall_gated_answer" "cms"."enum_mod_chat_settings_paywall_gated_answer" DEFAULT 'summary';
  ALTER TABLE "cms"."mod_chat_settings" ADD COLUMN "paywall_metered_enabled" boolean DEFAULT false;
  ALTER TABLE "cms"."mod_chat_settings" ADD COLUMN "paywall_metered_limit" numeric DEFAULT 10;
  ALTER TABLE "cms"."mod_chat_settings" ADD COLUMN "paywall_metered_period" "cms"."enum_mod_chat_settings_paywall_metered_period" DEFAULT 'month';
  ALTER TABLE "cms"."mod_chat_settings" ADD COLUMN "paywall_blocked_message" varchar DEFAULT 'You''ve reached the free limit for the chat. Upgrade to keep chatting.';
  ALTER TABLE "cms"."mod_chat_settings" ADD COLUMN "paywall_cta_label" varchar DEFAULT 'Upgrade';
  ALTER TABLE "cms"."mod_chat_settings" ADD COLUMN "paywall_cta_url" varchar DEFAULT '/pricing';
  ALTER TABLE "cms"."mod_chat_settings" ADD COLUMN "disallow_prompt_training" boolean DEFAULT true;
  ALTER TABLE "cms"."mod_chat_settings" ADD COLUMN "zero_data_retention" boolean DEFAULT false;
  ALTER TABLE "cms"."_mod_chat_settings_v" ADD COLUMN "version_default_model" varchar DEFAULT 'anthropic/claude-sonnet-5.5';
  ALTER TABLE "cms"."_mod_chat_settings_v" ADD COLUMN "version_knowledge_enabled" boolean DEFAULT false;
  ALTER TABLE "cms"."_mod_chat_settings_v" ADD COLUMN "version_knowledge_max_passages" numeric DEFAULT 6;
  ALTER TABLE "cms"."_mod_chat_settings_v" ADD COLUMN "version_knowledge_min_similarity" numeric DEFAULT 0.3;
  ALTER TABLE "cms"."_mod_chat_settings_v" ADD COLUMN "version_paywall_hard_enabled" boolean DEFAULT false;
  ALTER TABLE "cms"."_mod_chat_settings_v" ADD COLUMN "version_paywall_hard_requires" "cms"."enum__mod_chat_settings_v_version_paywall_hard_requires" DEFAULT 'premium';
  ALTER TABLE "cms"."_mod_chat_settings_v" ADD COLUMN "version_paywall_soft_enabled" boolean DEFAULT true;
  ALTER TABLE "cms"."_mod_chat_settings_v" ADD COLUMN "version_paywall_gated_answer" "cms"."enum__mod_chat_settings_v_version_paywall_gated_answer" DEFAULT 'summary';
  ALTER TABLE "cms"."_mod_chat_settings_v" ADD COLUMN "version_paywall_metered_enabled" boolean DEFAULT false;
  ALTER TABLE "cms"."_mod_chat_settings_v" ADD COLUMN "version_paywall_metered_limit" numeric DEFAULT 10;
  ALTER TABLE "cms"."_mod_chat_settings_v" ADD COLUMN "version_paywall_metered_period" "cms"."enum__mod_chat_settings_v_version_paywall_metered_period" DEFAULT 'month';
  ALTER TABLE "cms"."_mod_chat_settings_v" ADD COLUMN "version_paywall_blocked_message" varchar DEFAULT 'You''ve reached the free limit for the chat. Upgrade to keep chatting.';
  ALTER TABLE "cms"."_mod_chat_settings_v" ADD COLUMN "version_paywall_cta_label" varchar DEFAULT 'Upgrade';
  ALTER TABLE "cms"."_mod_chat_settings_v" ADD COLUMN "version_paywall_cta_url" varchar DEFAULT '/pricing';
  ALTER TABLE "cms"."_mod_chat_settings_v" ADD COLUMN "version_disallow_prompt_training" boolean DEFAULT true;
  ALTER TABLE "cms"."_mod_chat_settings_v" ADD COLUMN "version_zero_data_retention" boolean DEFAULT false;
  ALTER TABLE "cms"."kit_modules_mod_chat_models" ADD CONSTRAINT "kit_modules_mod_chat_models_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "cms"."kit_modules"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "cms"."kit_modules_mod_chat_knowledge_sources" ADD CONSTRAINT "kit_modules_mod_chat_knowledge_sources_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "cms"."kit_modules"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "cms"."mod_chat_settings_models" ADD CONSTRAINT "mod_chat_settings_models_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "cms"."mod_chat_settings"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "cms"."mod_chat_settings_knowledge_sources" ADD CONSTRAINT "mod_chat_settings_knowledge_sources_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "cms"."mod_chat_settings"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "cms"."_mod_chat_settings_v_version_models" ADD CONSTRAINT "_mod_chat_settings_v_version_models_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "cms"."_mod_chat_settings_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "cms"."_mod_chat_settings_v_version_knowledge_sources" ADD CONSTRAINT "_mod_chat_settings_v_version_knowledge_sources_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "cms"."_mod_chat_settings_v"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "kit_modules_mod_chat_models_order_idx" ON "cms"."kit_modules_mod_chat_models" USING btree ("_order");
  CREATE INDEX "kit_modules_mod_chat_models_parent_id_idx" ON "cms"."kit_modules_mod_chat_models" USING btree ("_parent_id");
  CREATE INDEX "kit_modules_mod_chat_knowledge_sources_order_idx" ON "cms"."kit_modules_mod_chat_knowledge_sources" USING btree ("_order");
  CREATE INDEX "kit_modules_mod_chat_knowledge_sources_parent_id_idx" ON "cms"."kit_modules_mod_chat_knowledge_sources" USING btree ("_parent_id");
  CREATE INDEX "mod_chat_settings_models_order_idx" ON "cms"."mod_chat_settings_models" USING btree ("_order");
  CREATE INDEX "mod_chat_settings_models_parent_id_idx" ON "cms"."mod_chat_settings_models" USING btree ("_parent_id");
  CREATE INDEX "mod_chat_settings_knowledge_sources_order_idx" ON "cms"."mod_chat_settings_knowledge_sources" USING btree ("_order");
  CREATE INDEX "mod_chat_settings_knowledge_sources_parent_id_idx" ON "cms"."mod_chat_settings_knowledge_sources" USING btree ("_parent_id");
  CREATE INDEX "_mod_chat_settings_v_version_models_order_idx" ON "cms"."_mod_chat_settings_v_version_models" USING btree ("_order");
  CREATE INDEX "_mod_chat_settings_v_version_models_parent_id_idx" ON "cms"."_mod_chat_settings_v_version_models" USING btree ("_parent_id");
  CREATE INDEX "_mod_chat_settings_v_version_knowledge_sources_order_idx" ON "cms"."_mod_chat_settings_v_version_knowledge_sources" USING btree ("_order");
  CREATE INDEX "_mod_chat_settings_v_version_knowledge_sources_parent_id_idx" ON "cms"."_mod_chat_settings_v_version_knowledge_sources" USING btree ("_parent_id");`);
}

export async function down({
  db,
  payload,
  req,
}: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP TABLE "cms"."kit_modules_mod_chat_models" CASCADE;
  DROP TABLE "cms"."kit_modules_mod_chat_knowledge_sources" CASCADE;
  DROP TABLE "cms"."mod_chat_settings_models" CASCADE;
  DROP TABLE "cms"."mod_chat_settings_knowledge_sources" CASCADE;
  DROP TABLE "cms"."_mod_chat_settings_v_version_models" CASCADE;
  DROP TABLE "cms"."_mod_chat_settings_v_version_knowledge_sources" CASCADE;
  ALTER TABLE "cms"."kit_modules" DROP COLUMN "mod_chat_default_model";
  ALTER TABLE "cms"."kit_modules" DROP COLUMN "mod_chat_knowledge_enabled";
  ALTER TABLE "cms"."kit_modules" DROP COLUMN "mod_chat_knowledge_max_passages";
  ALTER TABLE "cms"."kit_modules" DROP COLUMN "mod_chat_knowledge_min_similarity";
  ALTER TABLE "cms"."kit_modules" DROP COLUMN "mod_chat_paywall_hard_enabled";
  ALTER TABLE "cms"."kit_modules" DROP COLUMN "mod_chat_paywall_hard_requires";
  ALTER TABLE "cms"."kit_modules" DROP COLUMN "mod_chat_paywall_soft_enabled";
  ALTER TABLE "cms"."kit_modules" DROP COLUMN "mod_chat_paywall_gated_answer";
  ALTER TABLE "cms"."kit_modules" DROP COLUMN "mod_chat_paywall_metered_enabled";
  ALTER TABLE "cms"."kit_modules" DROP COLUMN "mod_chat_paywall_metered_limit";
  ALTER TABLE "cms"."kit_modules" DROP COLUMN "mod_chat_paywall_metered_period";
  ALTER TABLE "cms"."kit_modules" DROP COLUMN "mod_chat_paywall_blocked_message";
  ALTER TABLE "cms"."kit_modules" DROP COLUMN "mod_chat_paywall_cta_label";
  ALTER TABLE "cms"."kit_modules" DROP COLUMN "mod_chat_paywall_cta_url";
  ALTER TABLE "cms"."kit_modules" DROP COLUMN "mod_chat_disallow_prompt_training";
  ALTER TABLE "cms"."kit_modules" DROP COLUMN "mod_chat_zero_data_retention";
  ALTER TABLE "cms"."mod_chat_settings" DROP COLUMN "default_model";
  ALTER TABLE "cms"."mod_chat_settings" DROP COLUMN "knowledge_enabled";
  ALTER TABLE "cms"."mod_chat_settings" DROP COLUMN "knowledge_max_passages";
  ALTER TABLE "cms"."mod_chat_settings" DROP COLUMN "knowledge_min_similarity";
  ALTER TABLE "cms"."mod_chat_settings" DROP COLUMN "paywall_hard_enabled";
  ALTER TABLE "cms"."mod_chat_settings" DROP COLUMN "paywall_hard_requires";
  ALTER TABLE "cms"."mod_chat_settings" DROP COLUMN "paywall_soft_enabled";
  ALTER TABLE "cms"."mod_chat_settings" DROP COLUMN "paywall_gated_answer";
  ALTER TABLE "cms"."mod_chat_settings" DROP COLUMN "paywall_metered_enabled";
  ALTER TABLE "cms"."mod_chat_settings" DROP COLUMN "paywall_metered_limit";
  ALTER TABLE "cms"."mod_chat_settings" DROP COLUMN "paywall_metered_period";
  ALTER TABLE "cms"."mod_chat_settings" DROP COLUMN "paywall_blocked_message";
  ALTER TABLE "cms"."mod_chat_settings" DROP COLUMN "paywall_cta_label";
  ALTER TABLE "cms"."mod_chat_settings" DROP COLUMN "paywall_cta_url";
  ALTER TABLE "cms"."mod_chat_settings" DROP COLUMN "disallow_prompt_training";
  ALTER TABLE "cms"."mod_chat_settings" DROP COLUMN "zero_data_retention";
  ALTER TABLE "cms"."_mod_chat_settings_v" DROP COLUMN "version_default_model";
  ALTER TABLE "cms"."_mod_chat_settings_v" DROP COLUMN "version_knowledge_enabled";
  ALTER TABLE "cms"."_mod_chat_settings_v" DROP COLUMN "version_knowledge_max_passages";
  ALTER TABLE "cms"."_mod_chat_settings_v" DROP COLUMN "version_knowledge_min_similarity";
  ALTER TABLE "cms"."_mod_chat_settings_v" DROP COLUMN "version_paywall_hard_enabled";
  ALTER TABLE "cms"."_mod_chat_settings_v" DROP COLUMN "version_paywall_hard_requires";
  ALTER TABLE "cms"."_mod_chat_settings_v" DROP COLUMN "version_paywall_soft_enabled";
  ALTER TABLE "cms"."_mod_chat_settings_v" DROP COLUMN "version_paywall_gated_answer";
  ALTER TABLE "cms"."_mod_chat_settings_v" DROP COLUMN "version_paywall_metered_enabled";
  ALTER TABLE "cms"."_mod_chat_settings_v" DROP COLUMN "version_paywall_metered_limit";
  ALTER TABLE "cms"."_mod_chat_settings_v" DROP COLUMN "version_paywall_metered_period";
  ALTER TABLE "cms"."_mod_chat_settings_v" DROP COLUMN "version_paywall_blocked_message";
  ALTER TABLE "cms"."_mod_chat_settings_v" DROP COLUMN "version_paywall_cta_label";
  ALTER TABLE "cms"."_mod_chat_settings_v" DROP COLUMN "version_paywall_cta_url";
  ALTER TABLE "cms"."_mod_chat_settings_v" DROP COLUMN "version_disallow_prompt_training";
  ALTER TABLE "cms"."_mod_chat_settings_v" DROP COLUMN "version_zero_data_retention";
  DROP TYPE "cms"."enum_kit_modules_mod_chat_paywall_hard_requires";
  DROP TYPE "cms"."enum_kit_modules_mod_chat_paywall_gated_answer";
  DROP TYPE "cms"."enum_kit_modules_mod_chat_paywall_metered_period";
  DROP TYPE "cms"."enum_mod_chat_settings_paywall_hard_requires";
  DROP TYPE "cms"."enum_mod_chat_settings_paywall_gated_answer";
  DROP TYPE "cms"."enum_mod_chat_settings_paywall_metered_period";
  DROP TYPE "cms"."enum__mod_chat_settings_v_version_paywall_hard_requires";
  DROP TYPE "cms"."enum__mod_chat_settings_v_version_paywall_gated_answer";
  DROP TYPE "cms"."enum__mod_chat_settings_v_version_paywall_metered_period";`);
}
