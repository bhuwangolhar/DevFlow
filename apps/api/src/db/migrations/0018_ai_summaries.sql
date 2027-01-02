CREATE TABLE "ai_summaries" (
	"pull_request_id" uuid NOT NULL,
	"head_sha" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"result" jsonb,
	"ai_run_id" uuid,
	"provider" text,
	"model" text,
	"omitted_files" integer DEFAULT 0 NOT NULL,
	"error" text,
	"generated_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pk_ai_summaries" PRIMARY KEY("pull_request_id","head_sha"),
	CONSTRAINT "ck_ai_summaries_status" CHECK ("ai_summaries"."status" in ('pending', 'ready', 'failed'))
);
--> statement-breakpoint
ALTER TABLE "ai_summaries" ADD CONSTRAINT "fk_ai_summaries_pull_request_id" FOREIGN KEY ("pull_request_id") REFERENCES "public"."pull_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_summaries" ADD CONSTRAINT "fk_ai_summaries_ai_run_id" FOREIGN KEY ("ai_run_id") REFERENCES "public"."ai_runs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_ai_summaries_ai_run_id" ON "ai_summaries" USING btree ("ai_run_id");