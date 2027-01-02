CREATE TABLE "api_tokens" (
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"token_prefix" text NOT NULL,
	"token_hash" text NOT NULL,
	"scopes" text[] NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"last_used_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pk_api_tokens" PRIMARY KEY("id"),
	CONSTRAINT "uq_api_tokens_token_hash" UNIQUE("token_hash"),
	CONSTRAINT "ck_api_tokens_scopes" CHECK (cardinality("api_tokens"."scopes") > 0 and "api_tokens"."scopes" <@ array['issues:read', 'issues:write', 'pulls:read', 'pulls:write', 'checks:write'])
);
--> statement-breakpoint
CREATE TABLE "check_runs" (
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"pull_request_id" uuid NOT NULL,
	"head_sha" text NOT NULL,
	"name" text NOT NULL,
	"status" text NOT NULL,
	"conclusion" text,
	"summary" text DEFAULT '' NOT NULL,
	"details_url" text,
	"created_by_token_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pk_check_runs" PRIMARY KEY("id"),
	CONSTRAINT "uq_check_runs_pull_request_id_head_sha_name" UNIQUE("pull_request_id","head_sha","name"),
	CONSTRAINT "ck_check_runs_status" CHECK ("check_runs"."status" in ('queued', 'in_progress', 'completed')),
	CONSTRAINT "ck_check_runs_conclusion" CHECK (("check_runs"."status" = 'completed') = ("check_runs"."conclusion" is not null) and ("check_runs"."conclusion" is null or "check_runs"."conclusion" in ('success', 'failure', 'neutral', 'cancelled')))
);
--> statement-breakpoint
ALTER TABLE "api_tokens" ADD CONSTRAINT "fk_api_tokens_user_id" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "check_runs" ADD CONSTRAINT "fk_check_runs_pull_request_id" FOREIGN KEY ("pull_request_id") REFERENCES "public"."pull_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "check_runs" ADD CONSTRAINT "fk_check_runs_created_by_token_id" FOREIGN KEY ("created_by_token_id") REFERENCES "public"."api_tokens"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_api_tokens_user_id" ON "api_tokens" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_check_runs_created_by_token_id" ON "check_runs" USING btree ("created_by_token_id");