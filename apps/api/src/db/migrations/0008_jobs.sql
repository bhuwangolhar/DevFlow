CREATE TABLE "jobs" (
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"type" text NOT NULL,
	"payload" jsonb NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"run_at" timestamp with time zone DEFAULT now() NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"max_attempts" integer NOT NULL,
	"locked_at" timestamp with time zone,
	"locked_by" text,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	CONSTRAINT "pk_jobs" PRIMARY KEY("id"),
	CONSTRAINT "ck_jobs_status" CHECK ("jobs"."status" in ('queued', 'running', 'succeeded', 'failed', 'dead')),
	CONSTRAINT "ck_jobs_attempts" CHECK ("jobs"."attempts" >= 0 and "jobs"."max_attempts" >= 1)
);
--> statement-breakpoint
CREATE INDEX "idx_jobs_queued_run_at_id" ON "jobs" USING btree ("run_at","id") WHERE "jobs"."status" = 'queued';--> statement-breakpoint
CREATE INDEX "idx_jobs_running_locked_at" ON "jobs" USING btree ("locked_at") WHERE "jobs"."status" = 'running';