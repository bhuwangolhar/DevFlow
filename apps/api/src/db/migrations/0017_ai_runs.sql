CREATE TABLE "ai_runs" (
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"subject_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"model" text NOT NULL,
	"prompt_version" text NOT NULL,
	"input_tokens" integer DEFAULT 0 NOT NULL,
	"output_tokens" integer DEFAULT 0 NOT NULL,
	"latency_ms" integer,
	"status" text DEFAULT 'running' NOT NULL,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pk_ai_runs" PRIMARY KEY("id"),
	CONSTRAINT "ck_ai_runs_kind" CHECK ("ai_runs"."kind" in ('pr_summary', 'embedding')),
	CONSTRAINT "ck_ai_runs_status" CHECK ("ai_runs"."status" in ('running', 'succeeded', 'failed'))
);
--> statement-breakpoint
ALTER TABLE "ai_runs" ADD CONSTRAINT "fk_ai_runs_project_id" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_ai_runs_project_id_kind_created_at" ON "ai_runs" USING btree ("project_id","kind","created_at");