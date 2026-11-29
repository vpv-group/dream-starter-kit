import { MigrateDownArgs, MigrateUpArgs, sql } from "@payloadcms/db-postgres";

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "cms"."enum__site_settings_v_version_header_actions_variant" AS ENUM('default', 'glow', 'outline', 'secondary');
  CREATE TYPE "cms"."enum__image_generation_settings_v_version_model" AS ENUM('google/imagen-4.0-generate-001', 'google/imagen-4.0-fast-generate-001', 'openai/gpt-image-1', 'bfl/flux-pro-1.1');
  CREATE TYPE "cms"."enum__image_generation_settings_v_version_audit_failure_action" AS ENUM('publish', 'skip');
  CREATE TYPE "cms"."enum__image_generation_settings_v_version_audit_model" AS ENUM('anthropic/claude-sonnet-4.5', 'anthropic/claude-opus-4.1', 'anthropic/claude-haiku-4.5');
  CREATE TYPE "cms"."enum__profile_fields_v_version_fields_type" AS ENUM('text', 'textarea', 'number', 'select', 'multiselect', 'checkbox', 'date', 'url');
  CREATE TYPE "cms"."enum__profile_fields_v_version_fields_visibility" AS ENUM('public', 'members', 'private', 'admin');
  CREATE TYPE "cms"."enum__authentication_settings_v_version_onboarding_steps_step" AS ENUM('profile', 'invite', 'integrations', 'updates', 'plan');
  CREATE TYPE "cms"."enum__authentication_settings_v_version_login_methods_method" AS ENUM('password', 'magicLink', 'emailOtp', 'google', 'apple', 'sso');
  CREATE TYPE "cms"."enum__authentication_settings_v_version_account_model" AS ENUM('consumer', 'business', 'hybrid');
  CREATE TYPE "cms"."enum__authentication_settings_v_version_workspace_label" AS ENUM('Workspace', 'Organization', 'Team', 'Studio', 'Practice');
  CREATE TYPE "cms"."enum__authentication_settings_v_version_email_domain_mode" AS ENUM('off', 'allowlist', 'blocklist');
  ALTER TYPE "cms"."enum_reports_resolution" ADD VALUE 'suspended' BEFORE 'banned';
  ALTER TYPE "cms"."enum_payload_query_presets_related_collection" ADD VALUE 'payload-jobs';
  CREATE TABLE "cms"."_site_settings_v_version_header_submenu" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"label" varchar NOT NULL,
  	"url" varchar NOT NULL,
  	"description" varchar,
  	"_uuid" varchar
  );
  
  CREATE TABLE "cms"."_site_settings_v_version_header" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"label" varchar NOT NULL,
  	"url" varchar NOT NULL,
  	"_uuid" varchar
  );
  
  CREATE TABLE "cms"."_site_settings_v_version_header_actions" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"label" varchar NOT NULL,
  	"url" varchar NOT NULL,
  	"variant" "cms"."enum__site_settings_v_version_header_actions_variant" DEFAULT 'default',
  	"is_button" boolean DEFAULT true,
  	"_uuid" varchar
  );
  
  CREATE TABLE "cms"."_site_settings_v_version_footer_columns_links" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"label" varchar NOT NULL,
  	"url" varchar NOT NULL,
  	"_uuid" varchar
  );
  
  CREATE TABLE "cms"."_site_settings_v_version_footer_columns" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"title" varchar NOT NULL,
  	"_uuid" varchar
  );
  
  CREATE TABLE "cms"."_site_settings_v_version_footer_policies" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"label" varchar NOT NULL,
  	"url" varchar NOT NULL,
  	"_uuid" varchar
  );
  
  CREATE TABLE "cms"."_site_settings_v" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"version_site_name" varchar,
  	"version_site_description" varchar,
  	"version_contact_email" varchar,
  	"version_default_meta_title" varchar,
  	"version_default_meta_description" varchar,
  	"version_default_meta_image_id" integer,
  	"version_copyright" varchar,
  	"version_social_twitter" varchar,
  	"version_social_github" varchar,
  	"version_social_instagram" varchar,
  	"version_social_facebook" varchar,
  	"version_social_youtube" varchar,
  	"version_social_linkedin" varchar,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "cms"."_image_generation_settings_v" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"version_last_modified_by_id" integer,
  	"version_enabled" boolean DEFAULT true,
  	"version_model" "cms"."enum__image_generation_settings_v_version_model" DEFAULT 'google/imagen-4.0-generate-001',
  	"version_system_prompt" varchar,
  	"version_audit_enabled" boolean DEFAULT false,
  	"version_audit_max_attempts" numeric DEFAULT 3,
  	"version_audit_failure_action" "cms"."enum__image_generation_settings_v_version_audit_failure_action" DEFAULT 'publish',
  	"version_audit_model" "cms"."enum__image_generation_settings_v_version_audit_model" DEFAULT 'anthropic/claude-sonnet-4.5',
  	"version_audit_instructions" varchar,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "cms"."_profile_fields_v_version_fields_options" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"label" varchar,
  	"value" varchar,
  	"_uuid" varchar
  );
  
  CREATE TABLE "cms"."_profile_fields_v_version_fields" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"key" varchar NOT NULL,
  	"label" varchar NOT NULL,
  	"type" "cms"."enum__profile_fields_v_version_fields_type" DEFAULT 'text' NOT NULL,
  	"required" boolean DEFAULT false,
  	"visibility" "cms"."enum__profile_fields_v_version_fields_visibility" DEFAULT 'members',
  	"editable_by_member" boolean DEFAULT true,
  	"order" numeric DEFAULT 0,
  	"_uuid" varchar
  );
  
  CREATE TABLE "cms"."_profile_fields_v" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"version_last_modified_by_id" integer,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "cms"."_authentication_settings_v_version_onboarding_steps" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"step" "cms"."enum__authentication_settings_v_version_onboarding_steps_step",
  	"enabled" boolean DEFAULT false,
  	"_uuid" varchar
  );
  
  CREATE TABLE "cms"."_authentication_settings_v_version_login_methods" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"method" "cms"."enum__authentication_settings_v_version_login_methods_method" NOT NULL,
  	"enabled" boolean DEFAULT false,
  	"_uuid" varchar
  );
  
  CREATE TABLE "cms"."_authentication_settings_v_version_email_domains" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"domain" varchar,
  	"_uuid" varchar
  );
  
  CREATE TABLE "cms"."_authentication_settings_v_version_sso_domains" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"domain" varchar NOT NULL,
  	"provider_id" varchar,
  	"_uuid" varchar
  );
  
  CREATE TABLE "cms"."_authentication_settings_v" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"version_last_modified_by_id" integer,
  	"version_account_model" "cms"."enum__authentication_settings_v_version_account_model" DEFAULT 'consumer',
  	"version_account_model_chosen_at" timestamp(3) with time zone,
  	"version_workspace_label" "cms"."enum__authentication_settings_v_version_workspace_label" DEFAULT 'Workspace',
  	"version_workspace_url_prefix" varchar,
  	"version_invite_expiry_days" numeric DEFAULT 7,
  	"version_allow_invite_links" boolean DEFAULT true,
  	"version_allow_signups" boolean DEFAULT true,
  	"version_email_domain_mode" "cms"."enum__authentication_settings_v_version_email_domain_mode" DEFAULT 'off',
  	"version_terms_url" varchar DEFAULT '/legal/terms-of-service',
  	"version_privacy_url" varchar DEFAULT '/legal/privacy-policy',
  	"version_require_terms_acceptance" boolean DEFAULT false,
  	"version_post_login_redirect" varchar,
  	"version_post_signup_redirect" varchar,
  	"version_min_password_length" numeric DEFAULT 8,
  	"version_require_captcha" boolean DEFAULT false,
  	"version_sign_in_heading" varchar,
  	"version_sign_up_heading" varchar,
  	"version_subtitle" varchar,
  	"version_sso_button_label" varchar DEFAULT 'Continue with SAML SSO',
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "cms"."community_settings" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"last_modified_by_id" integer,
  	"comments_need_approval" boolean DEFAULT false,
  	"updated_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone
  );
  
  CREATE TABLE "cms"."_community_settings_v" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"version_last_modified_by_id" integer,
  	"version_comments_need_approval" boolean DEFAULT false,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "cms"."image_generation_settings" ADD COLUMN "last_modified_by_id" integer;
  ALTER TABLE "cms"."profile_fields" ADD COLUMN "last_modified_by_id" integer;
  ALTER TABLE "cms"."authentication_settings" ADD COLUMN "last_modified_by_id" integer;
  ALTER TABLE "cms"."_site_settings_v_version_header_submenu" ADD CONSTRAINT "_site_settings_v_version_header_submenu_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "cms"."_site_settings_v_version_header"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "cms"."_site_settings_v_version_header" ADD CONSTRAINT "_site_settings_v_version_header_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "cms"."_site_settings_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "cms"."_site_settings_v_version_header_actions" ADD CONSTRAINT "_site_settings_v_version_header_actions_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "cms"."_site_settings_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "cms"."_site_settings_v_version_footer_columns_links" ADD CONSTRAINT "_site_settings_v_version_footer_columns_links_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "cms"."_site_settings_v_version_footer_columns"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "cms"."_site_settings_v_version_footer_columns" ADD CONSTRAINT "_site_settings_v_version_footer_columns_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "cms"."_site_settings_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "cms"."_site_settings_v_version_footer_policies" ADD CONSTRAINT "_site_settings_v_version_footer_policies_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "cms"."_site_settings_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "cms"."_site_settings_v" ADD CONSTRAINT "_site_settings_v_version_default_meta_image_id_media_id_fk" FOREIGN KEY ("version_default_meta_image_id") REFERENCES "cms"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "cms"."_image_generation_settings_v" ADD CONSTRAINT "_image_generation_settings_v_version_last_modified__d698c020_fk" FOREIGN KEY ("version_last_modified_by_id") REFERENCES "cms"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "cms"."_profile_fields_v_version_fields_options" ADD CONSTRAINT "_profile_fields_v_version_fields_options_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "cms"."_profile_fields_v_version_fields"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "cms"."_profile_fields_v_version_fields" ADD CONSTRAINT "_profile_fields_v_version_fields_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "cms"."_profile_fields_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "cms"."_profile_fields_v" ADD CONSTRAINT "_profile_fields_v_version_last_modified_by_id_users_id_fk" FOREIGN KEY ("version_last_modified_by_id") REFERENCES "cms"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "cms"."_authentication_settings_v_version_onboarding_steps" ADD CONSTRAINT "_authentication_settings_v_version_onboarding_steps_0249d9bb_fk" FOREIGN KEY ("_parent_id") REFERENCES "cms"."_authentication_settings_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "cms"."_authentication_settings_v_version_login_methods" ADD CONSTRAINT "_authentication_settings_v_version_login_methods_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "cms"."_authentication_settings_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "cms"."_authentication_settings_v_version_email_domains" ADD CONSTRAINT "_authentication_settings_v_version_email_domains_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "cms"."_authentication_settings_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "cms"."_authentication_settings_v_version_sso_domains" ADD CONSTRAINT "_authentication_settings_v_version_sso_domains_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "cms"."_authentication_settings_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "cms"."_authentication_settings_v" ADD CONSTRAINT "_authentication_settings_v_version_last_modified_by_6dfd3230_fk" FOREIGN KEY ("version_last_modified_by_id") REFERENCES "cms"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "cms"."community_settings" ADD CONSTRAINT "community_settings_last_modified_by_id_users_id_fk" FOREIGN KEY ("last_modified_by_id") REFERENCES "cms"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "cms"."_community_settings_v" ADD CONSTRAINT "_community_settings_v_version_last_modified_by_id_users_id_fk" FOREIGN KEY ("version_last_modified_by_id") REFERENCES "cms"."users"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "_site_settings_v_version_header_submenu_order_idx" ON "cms"."_site_settings_v_version_header_submenu" USING btree ("_order");
  CREATE INDEX "_site_settings_v_version_header_submenu_parent_id_idx" ON "cms"."_site_settings_v_version_header_submenu" USING btree ("_parent_id");
  CREATE INDEX "_site_settings_v_version_header_order_idx" ON "cms"."_site_settings_v_version_header" USING btree ("_order");
  CREATE INDEX "_site_settings_v_version_header_parent_id_idx" ON "cms"."_site_settings_v_version_header" USING btree ("_parent_id");
  CREATE INDEX "_site_settings_v_version_header_actions_order_idx" ON "cms"."_site_settings_v_version_header_actions" USING btree ("_order");
  CREATE INDEX "_site_settings_v_version_header_actions_parent_id_idx" ON "cms"."_site_settings_v_version_header_actions" USING btree ("_parent_id");
  CREATE INDEX "_site_settings_v_version_footer_columns_links_order_idx" ON "cms"."_site_settings_v_version_footer_columns_links" USING btree ("_order");
  CREATE INDEX "_site_settings_v_version_footer_columns_links_parent_id_idx" ON "cms"."_site_settings_v_version_footer_columns_links" USING btree ("_parent_id");
  CREATE INDEX "_site_settings_v_version_footer_columns_order_idx" ON "cms"."_site_settings_v_version_footer_columns" USING btree ("_order");
  CREATE INDEX "_site_settings_v_version_footer_columns_parent_id_idx" ON "cms"."_site_settings_v_version_footer_columns" USING btree ("_parent_id");
  CREATE INDEX "_site_settings_v_version_footer_policies_order_idx" ON "cms"."_site_settings_v_version_footer_policies" USING btree ("_order");
  CREATE INDEX "_site_settings_v_version_footer_policies_parent_id_idx" ON "cms"."_site_settings_v_version_footer_policies" USING btree ("_parent_id");
  CREATE INDEX "_site_settings_v_version_default_meta_version_default_me_idx" ON "cms"."_site_settings_v" USING btree ("version_default_meta_image_id");
  CREATE INDEX "_site_settings_v_created_at_idx" ON "cms"."_site_settings_v" USING btree ("created_at");
  CREATE INDEX "_site_settings_v_updated_at_idx" ON "cms"."_site_settings_v" USING btree ("updated_at");
  CREATE INDEX "_image_generation_settings_v_version_version_last_modifi_idx" ON "cms"."_image_generation_settings_v" USING btree ("version_last_modified_by_id");
  CREATE INDEX "_image_generation_settings_v_created_at_idx" ON "cms"."_image_generation_settings_v" USING btree ("created_at");
  CREATE INDEX "_image_generation_settings_v_updated_at_idx" ON "cms"."_image_generation_settings_v" USING btree ("updated_at");
  CREATE INDEX "_profile_fields_v_version_fields_options_order_idx" ON "cms"."_profile_fields_v_version_fields_options" USING btree ("_order");
  CREATE INDEX "_profile_fields_v_version_fields_options_parent_id_idx" ON "cms"."_profile_fields_v_version_fields_options" USING btree ("_parent_id");
  CREATE INDEX "_profile_fields_v_version_fields_order_idx" ON "cms"."_profile_fields_v_version_fields" USING btree ("_order");
  CREATE INDEX "_profile_fields_v_version_fields_parent_id_idx" ON "cms"."_profile_fields_v_version_fields" USING btree ("_parent_id");
  CREATE INDEX "_profile_fields_v_version_version_last_modified_by_idx" ON "cms"."_profile_fields_v" USING btree ("version_last_modified_by_id");
  CREATE INDEX "_profile_fields_v_created_at_idx" ON "cms"."_profile_fields_v" USING btree ("created_at");
  CREATE INDEX "_profile_fields_v_updated_at_idx" ON "cms"."_profile_fields_v" USING btree ("updated_at");
  CREATE INDEX "_authentication_settings_v_version_onboarding_steps_order_idx" ON "cms"."_authentication_settings_v_version_onboarding_steps" USING btree ("_order");
  CREATE INDEX "_authentication_settings_v_version_onboarding_step_a92bad1f_idx" ON "cms"."_authentication_settings_v_version_onboarding_steps" USING btree ("_parent_id");
  CREATE INDEX "_authentication_settings_v_version_login_methods_order_idx" ON "cms"."_authentication_settings_v_version_login_methods" USING btree ("_order");
  CREATE INDEX "_authentication_settings_v_version_login_methods_parent_id_idx" ON "cms"."_authentication_settings_v_version_login_methods" USING btree ("_parent_id");
  CREATE INDEX "_authentication_settings_v_version_email_domains_order_idx" ON "cms"."_authentication_settings_v_version_email_domains" USING btree ("_order");
  CREATE INDEX "_authentication_settings_v_version_email_domains_parent_id_idx" ON "cms"."_authentication_settings_v_version_email_domains" USING btree ("_parent_id");
  CREATE INDEX "_authentication_settings_v_version_sso_domains_order_idx" ON "cms"."_authentication_settings_v_version_sso_domains" USING btree ("_order");
  CREATE INDEX "_authentication_settings_v_version_sso_domains_parent_id_idx" ON "cms"."_authentication_settings_v_version_sso_domains" USING btree ("_parent_id");
  CREATE INDEX "_authentication_settings_v_version_version_last_modified_idx" ON "cms"."_authentication_settings_v" USING btree ("version_last_modified_by_id");
  CREATE INDEX "_authentication_settings_v_created_at_idx" ON "cms"."_authentication_settings_v" USING btree ("created_at");
  CREATE INDEX "_authentication_settings_v_updated_at_idx" ON "cms"."_authentication_settings_v" USING btree ("updated_at");
  CREATE INDEX "community_settings_last_modified_by_idx" ON "cms"."community_settings" USING btree ("last_modified_by_id");
  CREATE INDEX "_community_settings_v_version_version_last_modified_by_idx" ON "cms"."_community_settings_v" USING btree ("version_last_modified_by_id");
  CREATE INDEX "_community_settings_v_created_at_idx" ON "cms"."_community_settings_v" USING btree ("created_at");
  CREATE INDEX "_community_settings_v_updated_at_idx" ON "cms"."_community_settings_v" USING btree ("updated_at");
  ALTER TABLE "cms"."image_generation_settings" ADD CONSTRAINT "image_generation_settings_last_modified_by_id_users_id_fk" FOREIGN KEY ("last_modified_by_id") REFERENCES "cms"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "cms"."profile_fields" ADD CONSTRAINT "profile_fields_last_modified_by_id_users_id_fk" FOREIGN KEY ("last_modified_by_id") REFERENCES "cms"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "cms"."authentication_settings" ADD CONSTRAINT "authentication_settings_last_modified_by_id_users_id_fk" FOREIGN KEY ("last_modified_by_id") REFERENCES "cms"."users"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "image_generation_settings_last_modified_by_idx" ON "cms"."image_generation_settings" USING btree ("last_modified_by_id");
  CREATE INDEX "profile_fields_last_modified_by_idx" ON "cms"."profile_fields" USING btree ("last_modified_by_id");
  CREATE INDEX "authentication_settings_last_modified_by_idx" ON "cms"."authentication_settings" USING btree ("last_modified_by_id");`);
}

export async function down({
  db,
  payload,
  req,
}: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "cms"."_site_settings_v_version_header_submenu" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "cms"."_site_settings_v_version_header" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "cms"."_site_settings_v_version_header_actions" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "cms"."_site_settings_v_version_footer_columns_links" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "cms"."_site_settings_v_version_footer_columns" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "cms"."_site_settings_v_version_footer_policies" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "cms"."_site_settings_v" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "cms"."_image_generation_settings_v" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "cms"."_profile_fields_v_version_fields_options" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "cms"."_profile_fields_v_version_fields" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "cms"."_profile_fields_v" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "cms"."_authentication_settings_v_version_onboarding_steps" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "cms"."_authentication_settings_v_version_login_methods" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "cms"."_authentication_settings_v_version_email_domains" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "cms"."_authentication_settings_v_version_sso_domains" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "cms"."_authentication_settings_v" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "cms"."community_settings" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "cms"."_community_settings_v" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "cms"."_site_settings_v_version_header_submenu" CASCADE;
  DROP TABLE "cms"."_site_settings_v_version_header" CASCADE;
  DROP TABLE "cms"."_site_settings_v_version_header_actions" CASCADE;
  DROP TABLE "cms"."_site_settings_v_version_footer_columns_links" CASCADE;
  DROP TABLE "cms"."_site_settings_v_version_footer_columns" CASCADE;
  DROP TABLE "cms"."_site_settings_v_version_footer_policies" CASCADE;
  DROP TABLE "cms"."_site_settings_v" CASCADE;
  DROP TABLE "cms"."_image_generation_settings_v" CASCADE;
  DROP TABLE "cms"."_profile_fields_v_version_fields_options" CASCADE;
  DROP TABLE "cms"."_profile_fields_v_version_fields" CASCADE;
  DROP TABLE "cms"."_profile_fields_v" CASCADE;
  DROP TABLE "cms"."_authentication_settings_v_version_onboarding_steps" CASCADE;
  DROP TABLE "cms"."_authentication_settings_v_version_login_methods" CASCADE;
  DROP TABLE "cms"."_authentication_settings_v_version_email_domains" CASCADE;
  DROP TABLE "cms"."_authentication_settings_v_version_sso_domains" CASCADE;
  DROP TABLE "cms"."_authentication_settings_v" CASCADE;
  DROP TABLE "cms"."community_settings" CASCADE;
  DROP TABLE "cms"."_community_settings_v" CASCADE;
  ALTER TABLE "cms"."image_generation_settings" DROP CONSTRAINT "image_generation_settings_last_modified_by_id_users_id_fk";
  
  ALTER TABLE "cms"."profile_fields" DROP CONSTRAINT "profile_fields_last_modified_by_id_users_id_fk";
  
  ALTER TABLE "cms"."authentication_settings" DROP CONSTRAINT "authentication_settings_last_modified_by_id_users_id_fk";
  
  ALTER TABLE "cms"."reports" ALTER COLUMN "resolution" SET DATA TYPE text;
  ALTER TABLE "cms"."reports" ALTER COLUMN "resolution" SET DEFAULT 'none'::text;
  DROP TYPE "cms"."enum_reports_resolution";
  CREATE TYPE "cms"."enum_reports_resolution" AS ENUM('none', 'hidden', 'deleted', 'warned', 'banned');
  ALTER TABLE "cms"."reports" ALTER COLUMN "resolution" SET DEFAULT 'none'::"cms"."enum_reports_resolution";
  ALTER TABLE "cms"."reports" ALTER COLUMN "resolution" SET DATA TYPE "cms"."enum_reports_resolution" USING "resolution"::"cms"."enum_reports_resolution";
  ALTER TABLE "cms"."payload_query_presets" ALTER COLUMN "related_collection" SET DATA TYPE text;
  DROP TYPE "cms"."enum_payload_query_presets_related_collection";
  CREATE TYPE "cms"."enum_payload_query_presets_related_collection" AS ENUM('media', 'posts', 'videos', 'audio', 'photos', 'series', 'lessons', 'locations', 'events', 'community-posts', 'comments', 'reviews', 'reports', 'users', 'enrollments', 'notifications', 'banners', 'pages', 'legal');
  ALTER TABLE "cms"."payload_query_presets" ALTER COLUMN "related_collection" SET DATA TYPE "cms"."enum_payload_query_presets_related_collection" USING "related_collection"::"cms"."enum_payload_query_presets_related_collection";
  DROP INDEX "cms"."image_generation_settings_last_modified_by_idx";
  DROP INDEX "cms"."profile_fields_last_modified_by_idx";
  DROP INDEX "cms"."authentication_settings_last_modified_by_idx";
  ALTER TABLE "cms"."image_generation_settings" DROP COLUMN "last_modified_by_id";
  ALTER TABLE "cms"."profile_fields" DROP COLUMN "last_modified_by_id";
  ALTER TABLE "cms"."authentication_settings" DROP COLUMN "last_modified_by_id";
  DROP TYPE "cms"."enum__site_settings_v_version_header_actions_variant";
  DROP TYPE "cms"."enum__image_generation_settings_v_version_model";
  DROP TYPE "cms"."enum__image_generation_settings_v_version_audit_failure_action";
  DROP TYPE "cms"."enum__image_generation_settings_v_version_audit_model";
  DROP TYPE "cms"."enum__profile_fields_v_version_fields_type";
  DROP TYPE "cms"."enum__profile_fields_v_version_fields_visibility";
  DROP TYPE "cms"."enum__authentication_settings_v_version_onboarding_steps_step";
  DROP TYPE "cms"."enum__authentication_settings_v_version_login_methods_method";
  DROP TYPE "cms"."enum__authentication_settings_v_version_account_model";
  DROP TYPE "cms"."enum__authentication_settings_v_version_workspace_label";
  DROP TYPE "cms"."enum__authentication_settings_v_version_email_domain_mode";`);
}
