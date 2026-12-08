CREATE SCHEMA IF NOT EXISTS "talabatna";
--> statement-breakpoint
CREATE TABLE "talabatna"."cart_entry" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"item_id" uuid NOT NULL,
	"qty_steps" integer NOT NULL,
	"unit" text NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"state" text DEFAULT 'needed' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cart_entry_qty_non_negative" CHECK ("talabatna"."cart_entry"."qty_steps" >= 0),
	CONSTRAINT "cart_entry_state" CHECK ("talabatna"."cart_entry"."state" in ('needed', 'bought', 'later'))
);
--> statement-breakpoint
CREATE TABLE "talabatna"."cart_entry_contributor" (
	"entry_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"first_added_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cart_entry_contributor_entry_id_member_id_pk" PRIMARY KEY("entry_id","member_id")
);
--> statement-breakpoint
CREATE TABLE "talabatna"."catalog_item" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"emoji" text NOT NULL,
	"category_id" uuid NOT NULL,
	"default_unit" text NOT NULL,
	"hidden" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "talabatna"."category" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"color" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"hidden" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "talabatna"."family" (
	"id" integer PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "family_singleton" CHECK ("talabatna"."family"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE "talabatna"."family_link" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"family_id" integer NOT NULL,
	"secret_hash" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "talabatna"."member" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"family_id" integer NOT NULL,
	"name" text NOT NULL,
	"token_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "member_name_not_empty" CHECK (length(trim("talabatna"."member"."name")) > 0)
);
--> statement-breakpoint
CREATE TABLE "talabatna"."meta" (
	"id" integer PRIMARY KEY NOT NULL,
	"version" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "meta_singleton" CHECK ("talabatna"."meta"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE "talabatna"."op_log" (
	"op_id" text PRIMARY KEY NOT NULL,
	"member_id" uuid NOT NULL,
	"applied_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "talabatna"."purchase_counts" (
	"item_id" uuid PRIMARY KEY NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	"last_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "talabatna"."push_batch" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"actor_id" uuid NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"due_at" timestamp with time zone DEFAULT now() NOT NULL,
	"claimed_at" timestamp with time zone,
	"sent_at" timestamp with time zone,
	"fail_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "talabatna"."push_subscription" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"member_id" uuid NOT NULL,
	"endpoint" text NOT NULL,
	"p256dh" text NOT NULL,
	"auth" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "talabatna"."cart_entry" ADD CONSTRAINT "cart_entry_item_id_catalog_item_id_fk" FOREIGN KEY ("item_id") REFERENCES "talabatna"."catalog_item"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "talabatna"."cart_entry_contributor" ADD CONSTRAINT "cart_entry_contributor_entry_id_cart_entry_id_fk" FOREIGN KEY ("entry_id") REFERENCES "talabatna"."cart_entry"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "talabatna"."cart_entry_contributor" ADD CONSTRAINT "cart_entry_contributor_member_id_member_id_fk" FOREIGN KEY ("member_id") REFERENCES "talabatna"."member"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "talabatna"."catalog_item" ADD CONSTRAINT "catalog_item_category_id_category_id_fk" FOREIGN KEY ("category_id") REFERENCES "talabatna"."category"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "talabatna"."family_link" ADD CONSTRAINT "family_link_family_id_family_id_fk" FOREIGN KEY ("family_id") REFERENCES "talabatna"."family"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "talabatna"."member" ADD CONSTRAINT "member_family_id_family_id_fk" FOREIGN KEY ("family_id") REFERENCES "talabatna"."family"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "talabatna"."op_log" ADD CONSTRAINT "op_log_member_id_member_id_fk" FOREIGN KEY ("member_id") REFERENCES "talabatna"."member"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "talabatna"."purchase_counts" ADD CONSTRAINT "purchase_counts_item_id_catalog_item_id_fk" FOREIGN KEY ("item_id") REFERENCES "talabatna"."catalog_item"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "talabatna"."push_batch" ADD CONSTRAINT "push_batch_actor_id_member_id_fk" FOREIGN KEY ("actor_id") REFERENCES "talabatna"."member"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "talabatna"."push_subscription" ADD CONSTRAINT "push_subscription_member_id_member_id_fk" FOREIGN KEY ("member_id") REFERENCES "talabatna"."member"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "cart_entry_item_unique" ON "talabatna"."cart_entry" USING btree ("item_id");--> statement-breakpoint
CREATE UNIQUE INDEX "catalog_item_slug_unique" ON "talabatna"."catalog_item" USING btree ("slug");--> statement-breakpoint
CREATE UNIQUE INDEX "category_slug_unique" ON "talabatna"."category" USING btree ("slug");--> statement-breakpoint
CREATE UNIQUE INDEX "family_link_secret_hash_unique" ON "talabatna"."family_link" USING btree ("secret_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "family_link_one_active" ON "talabatna"."family_link" USING btree ("family_id") WHERE "talabatna"."family_link"."active";--> statement-breakpoint
CREATE UNIQUE INDEX "member_token_hash_unique" ON "talabatna"."member" USING btree ("token_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "push_batch_one_open" ON "talabatna"."push_batch" USING btree ("actor_id","kind") WHERE "talabatna"."push_batch"."sent_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "push_subscription_endpoint_unique" ON "talabatna"."push_subscription" USING btree ("endpoint");