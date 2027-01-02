CREATE TABLE "pull_request_files" (
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"pull_request_id" uuid NOT NULL,
	"path" text NOT NULL,
	"old_path" text,
	"change_type" text NOT NULL,
	"is_binary" boolean DEFAULT false NOT NULL,
	"is_truncated" boolean DEFAULT false NOT NULL,
	"additions" integer NOT NULL,
	"deletions" integer NOT NULL,
	"patch" text NOT NULL,
	CONSTRAINT "pk_pull_request_files" PRIMARY KEY("id"),
	CONSTRAINT "uq_pull_request_files_pull_request_id_path" UNIQUE("pull_request_id","path"),
	CONSTRAINT "ck_pull_request_files_change_type" CHECK ("pull_request_files"."change_type" in ('added', 'modified', 'deleted', 'renamed'))
);
--> statement-breakpoint
CREATE TABLE "pull_requests" (
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"title" text NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"author_id" uuid NOT NULL,
	"source_branch" text NOT NULL,
	"target_branch" text NOT NULL,
	"head_sha" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"is_draft" boolean DEFAULT false NOT NULL,
	"merged_at" timestamp with time zone,
	"merged_by" uuid,
	"closed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pk_pull_requests" PRIMARY KEY("id"),
	CONSTRAINT "uq_pull_requests_project_id_number" UNIQUE("project_id","number"),
	CONSTRAINT "ck_pull_requests_status" CHECK ("pull_requests"."status" in ('open', 'merged', 'closed')),
	CONSTRAINT "ck_pull_requests_branches" CHECK ("pull_requests"."source_branch" <> "pull_requests"."target_branch"),
	CONSTRAINT "ck_pull_requests_head_sha" CHECK ("pull_requests"."head_sha" ~ '^[0-9a-f]{40}$')
);
--> statement-breakpoint
ALTER TABLE "pull_request_files" ADD CONSTRAINT "fk_pull_request_files_pull_request_id" FOREIGN KEY ("pull_request_id") REFERENCES "public"."pull_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pull_requests" ADD CONSTRAINT "fk_pull_requests_project_id" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pull_requests" ADD CONSTRAINT "fk_pull_requests_author_id" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pull_requests" ADD CONSTRAINT "fk_pull_requests_merged_by" FOREIGN KEY ("merged_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_pull_requests_project_id_created_at_id" ON "pull_requests" USING btree ("project_id","created_at","id");--> statement-breakpoint
CREATE INDEX "idx_pull_requests_author_id" ON "pull_requests" USING btree ("author_id");--> statement-breakpoint
CREATE INDEX "idx_pull_requests_merged_by" ON "pull_requests" USING btree ("merged_by");