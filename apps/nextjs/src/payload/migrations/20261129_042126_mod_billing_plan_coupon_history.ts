// GENERATED copy (`pnpm mod sync`) of modules/billing/src/payload/migrations/20261129_042126_mod_billing_plan_coupon_history.ts
// so the local `payload migrate` CLI applies it — do not edit.
import { MigrateDownArgs, MigrateUpArgs, sql } from "@payloadcms/db-postgres";

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "cms"."enum__mod_billing_plans_v_version_entitlement" AS ENUM('members', 'premium');
  CREATE TYPE "cms"."enum__mod_billing_plans_v_version_sync_status" AS ENUM('unsynced', 'synced', 'error');
  CREATE TYPE "cms"."enum__mod_billing_plans_v_version_pricing_type" AS ENUM('recurring', 'one_time');
  CREATE TYPE "cms"."enum__mod_billing_plans_v_version_interval" AS ENUM('day', 'week', 'month', 'year');
  CREATE TYPE "cms"."enum__mod_billing_plans_v_version_intro_offer_intro_interval" AS ENUM('month', 'year');
  CREATE TYPE "cms"."enum__mod_billing_coupons_v_version_sync_status" AS ENUM('unsynced', 'synced', 'error');
  CREATE TYPE "cms"."enum__mod_billing_coupons_v_version_discount_type" AS ENUM('percent_off', 'amount_off');
  CREATE TYPE "cms"."enum__mod_billing_coupons_v_version_duration" AS ENUM('once', 'repeating', 'forever');
  CREATE TYPE "cms"."enum__mod_billing_coupons_v_version_duration_unit" AS ENUM('month', 'year');
  CREATE TABLE "cms"."_mod_billing_plans_v_version_features" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"text" varchar NOT NULL,
  	"included" boolean DEFAULT true,
  	"_uuid" varchar
  );
  
  CREATE TABLE "cms"."_mod_billing_plans_v" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"parent_id" integer,
  	"version_last_modified_by_id" integer,
  	"version_entitlement" "cms"."enum__mod_billing_plans_v_version_entitlement" DEFAULT 'premium',
  	"version_skip_sync" boolean DEFAULT false,
  	"version_sync_status" "cms"."enum__mod_billing_plans_v_version_sync_status" DEFAULT 'unsynced',
  	"version_sync_error" varchar,
  	"version_last_synced_at" timestamp(3) with time zone,
  	"version_name" varchar NOT NULL,
  	"version_active" boolean DEFAULT true,
  	"version_slug" varchar NOT NULL,
  	"version_description" varchar,
  	"version_pricing_type" "cms"."enum__mod_billing_plans_v_version_pricing_type" DEFAULT 'recurring' NOT NULL,
  	"version_interval" "cms"."enum__mod_billing_plans_v_version_interval" DEFAULT 'month',
  	"version_interval_count" numeric DEFAULT 1,
  	"version_unit_amount" numeric NOT NULL,
  	"version_currency" varchar DEFAULT 'usd' NOT NULL,
  	"version_trial_days" numeric,
  	"version_intro_offer_enabled" boolean DEFAULT false,
  	"version_intro_offer_intro_amount" numeric,
  	"version_intro_offer_intro_interval" "cms"."enum__mod_billing_plans_v_version_intro_offer_intro_interval" DEFAULT 'month',
  	"version_intro_offer_intro_periods" numeric DEFAULT 1,
  	"version_badge" varchar,
  	"version_highlighted" boolean DEFAULT false,
  	"version_display_order" numeric DEFAULT 0,
  	"version_stripe_product_id" varchar,
  	"version_stripe_price_id" varchar,
  	"version_stripe_intro_coupon_id" varchar,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "cms"."_mod_billing_coupons_v" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"parent_id" integer,
  	"version_last_modified_by_id" integer,
  	"version_times_redeemed" numeric DEFAULT 0,
  	"version_active" boolean DEFAULT true,
  	"version_skip_sync" boolean DEFAULT false,
  	"version_sync_status" "cms"."enum__mod_billing_coupons_v_version_sync_status" DEFAULT 'unsynced',
  	"version_sync_error" varchar,
  	"version_last_synced_at" timestamp(3) with time zone,
  	"version_name" varchar NOT NULL,
  	"version_discount_type" "cms"."enum__mod_billing_coupons_v_version_discount_type" DEFAULT 'percent_off' NOT NULL,
  	"version_value" numeric NOT NULL,
  	"version_currency" varchar DEFAULT 'usd',
  	"version_duration" "cms"."enum__mod_billing_coupons_v_version_duration" DEFAULT 'once' NOT NULL,
  	"version_duration_count" numeric DEFAULT 1,
  	"version_duration_unit" "cms"."enum__mod_billing_coupons_v_version_duration_unit" DEFAULT 'month',
  	"version_max_redemptions" numeric,
  	"version_redeem_by" timestamp(3) with time zone,
  	"version_minimum_amount" numeric,
  	"version_code" varchar,
  	"version_is_welcome_offer" boolean DEFAULT false,
  	"version_stripe_coupon_id" varchar,
  	"version_stripe_promotion_code_id" varchar,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "cms"."_mod_billing_coupons_v_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"mod_billing_plans_id" integer
  );
  
  ALTER TABLE "cms"."mod_billing_plans" ADD COLUMN "last_modified_by_id" integer;
  ALTER TABLE "cms"."mod_billing_coupons" ADD COLUMN "last_modified_by_id" integer;
  ALTER TABLE "cms"."_mod_billing_plans_v_version_features" ADD CONSTRAINT "_mod_billing_plans_v_version_features_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "cms"."_mod_billing_plans_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "cms"."_mod_billing_plans_v" ADD CONSTRAINT "_mod_billing_plans_v_parent_id_mod_billing_plans_id_fk" FOREIGN KEY ("parent_id") REFERENCES "cms"."mod_billing_plans"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "cms"."_mod_billing_plans_v" ADD CONSTRAINT "_mod_billing_plans_v_version_last_modified_by_id_users_id_fk" FOREIGN KEY ("version_last_modified_by_id") REFERENCES "cms"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "cms"."_mod_billing_coupons_v" ADD CONSTRAINT "_mod_billing_coupons_v_parent_id_mod_billing_coupons_id_fk" FOREIGN KEY ("parent_id") REFERENCES "cms"."mod_billing_coupons"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "cms"."_mod_billing_coupons_v" ADD CONSTRAINT "_mod_billing_coupons_v_version_last_modified_by_id_users_id_fk" FOREIGN KEY ("version_last_modified_by_id") REFERENCES "cms"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "cms"."_mod_billing_coupons_v_rels" ADD CONSTRAINT "_mod_billing_coupons_v_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "cms"."_mod_billing_coupons_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "cms"."_mod_billing_coupons_v_rels" ADD CONSTRAINT "_mod_billing_coupons_v_rels_mod_billing_plans_fk" FOREIGN KEY ("mod_billing_plans_id") REFERENCES "cms"."mod_billing_plans"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "_mod_billing_plans_v_version_features_order_idx" ON "cms"."_mod_billing_plans_v_version_features" USING btree ("_order");
  CREATE INDEX "_mod_billing_plans_v_version_features_parent_id_idx" ON "cms"."_mod_billing_plans_v_version_features" USING btree ("_parent_id");
  CREATE INDEX "_mod_billing_plans_v_parent_idx" ON "cms"."_mod_billing_plans_v" USING btree ("parent_id");
  CREATE INDEX "_mod_billing_plans_v_version_version_last_modified_by_idx" ON "cms"."_mod_billing_plans_v" USING btree ("version_last_modified_by_id");
  CREATE INDEX "_mod_billing_plans_v_version_version_slug_idx" ON "cms"."_mod_billing_plans_v" USING btree ("version_slug");
  CREATE INDEX "_mod_billing_plans_v_version_version_updated_at_idx" ON "cms"."_mod_billing_plans_v" USING btree ("version_updated_at");
  CREATE INDEX "_mod_billing_plans_v_version_version_created_at_idx" ON "cms"."_mod_billing_plans_v" USING btree ("version_created_at");
  CREATE INDEX "_mod_billing_plans_v_created_at_idx" ON "cms"."_mod_billing_plans_v" USING btree ("created_at");
  CREATE INDEX "_mod_billing_plans_v_updated_at_idx" ON "cms"."_mod_billing_plans_v" USING btree ("updated_at");
  CREATE INDEX "_mod_billing_coupons_v_parent_idx" ON "cms"."_mod_billing_coupons_v" USING btree ("parent_id");
  CREATE INDEX "_mod_billing_coupons_v_version_version_last_modified_by_idx" ON "cms"."_mod_billing_coupons_v" USING btree ("version_last_modified_by_id");
  CREATE INDEX "_mod_billing_coupons_v_version_version_updated_at_idx" ON "cms"."_mod_billing_coupons_v" USING btree ("version_updated_at");
  CREATE INDEX "_mod_billing_coupons_v_version_version_created_at_idx" ON "cms"."_mod_billing_coupons_v" USING btree ("version_created_at");
  CREATE INDEX "_mod_billing_coupons_v_created_at_idx" ON "cms"."_mod_billing_coupons_v" USING btree ("created_at");
  CREATE INDEX "_mod_billing_coupons_v_updated_at_idx" ON "cms"."_mod_billing_coupons_v" USING btree ("updated_at");
  CREATE INDEX "_mod_billing_coupons_v_rels_order_idx" ON "cms"."_mod_billing_coupons_v_rels" USING btree ("order");
  CREATE INDEX "_mod_billing_coupons_v_rels_parent_idx" ON "cms"."_mod_billing_coupons_v_rels" USING btree ("parent_id");
  CREATE INDEX "_mod_billing_coupons_v_rels_path_idx" ON "cms"."_mod_billing_coupons_v_rels" USING btree ("path");
  CREATE INDEX "_mod_billing_coupons_v_rels_mod_billing_plans_id_idx" ON "cms"."_mod_billing_coupons_v_rels" USING btree ("mod_billing_plans_id");
  ALTER TABLE "cms"."mod_billing_plans" ADD CONSTRAINT "mod_billing_plans_last_modified_by_id_users_id_fk" FOREIGN KEY ("last_modified_by_id") REFERENCES "cms"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "cms"."mod_billing_coupons" ADD CONSTRAINT "mod_billing_coupons_last_modified_by_id_users_id_fk" FOREIGN KEY ("last_modified_by_id") REFERENCES "cms"."users"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "mod_billing_plans_last_modified_by_idx" ON "cms"."mod_billing_plans" USING btree ("last_modified_by_id");
  CREATE INDEX "mod_billing_coupons_last_modified_by_idx" ON "cms"."mod_billing_coupons" USING btree ("last_modified_by_id");`);
}

export async function down({
  db,
  payload,
  req,
}: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "cms"."_mod_billing_plans_v_version_features" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "cms"."_mod_billing_plans_v" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "cms"."_mod_billing_coupons_v" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "cms"."_mod_billing_coupons_v_rels" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "cms"."_mod_billing_plans_v_version_features" CASCADE;
  DROP TABLE "cms"."_mod_billing_plans_v" CASCADE;
  DROP TABLE "cms"."_mod_billing_coupons_v" CASCADE;
  DROP TABLE "cms"."_mod_billing_coupons_v_rels" CASCADE;
  ALTER TABLE "cms"."mod_billing_plans" DROP CONSTRAINT "mod_billing_plans_last_modified_by_id_users_id_fk";
  
  ALTER TABLE "cms"."mod_billing_coupons" DROP CONSTRAINT "mod_billing_coupons_last_modified_by_id_users_id_fk";
  
  DROP INDEX "cms"."mod_billing_plans_last_modified_by_idx";
  DROP INDEX "cms"."mod_billing_coupons_last_modified_by_idx";
  ALTER TABLE "cms"."mod_billing_plans" DROP COLUMN "last_modified_by_id";
  ALTER TABLE "cms"."mod_billing_coupons" DROP COLUMN "last_modified_by_id";
  DROP TYPE "cms"."enum__mod_billing_plans_v_version_entitlement";
  DROP TYPE "cms"."enum__mod_billing_plans_v_version_sync_status";
  DROP TYPE "cms"."enum__mod_billing_plans_v_version_pricing_type";
  DROP TYPE "cms"."enum__mod_billing_plans_v_version_interval";
  DROP TYPE "cms"."enum__mod_billing_plans_v_version_intro_offer_intro_interval";
  DROP TYPE "cms"."enum__mod_billing_coupons_v_version_sync_status";
  DROP TYPE "cms"."enum__mod_billing_coupons_v_version_discount_type";
  DROP TYPE "cms"."enum__mod_billing_coupons_v_version_duration";
  DROP TYPE "cms"."enum__mod_billing_coupons_v_version_duration_unit";`);
}
