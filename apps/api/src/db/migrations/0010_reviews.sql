CREATE TABLE "pr_comments" (
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"pull_request_id" uuid NOT NULL,
	"review_id" uuid,
	"author_id" uuid NOT NULL,
	"file_path" text NOT NULL,
	"line" integer NOT NULL,
	"side" text NOT NULL,
	"head_sha" text NOT NULL,
	"body" text NOT NULL,
	"parent_id" uuid,
	"resolved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pk_pr_comments" PRIMARY KEY("id"),
	CONSTRAINT "ck_pr_comments_side" CHECK ("pr_comments"."side" in ('left', 'right')),
	CONSTRAINT "ck_pr_comments_line" CHECK ("pr_comments"."line" > 0)
);
--> statement-breakpoint
CREATE TABLE "pr_reviews" (
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"pull_request_id" uuid NOT NULL,
	"reviewer_id" uuid NOT NULL,
	"state" text NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"head_sha" text NOT NULL,
	"submitted_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pk_pr_reviews" PRIMARY KEY("id"),
	CONSTRAINT "ck_pr_reviews_state" CHECK ("pr_reviews"."state" in ('approved', 'changes_requested', 'commented', 'dismissed'))
);
--> statement-breakpoint
ALTER TABLE "pr_comments" ADD CONSTRAINT "fk_pr_comments_pull_request_id" FOREIGN KEY ("pull_request_id") REFERENCES "public"."pull_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pr_comments" ADD CONSTRAINT "fk_pr_comments_review_id" FOREIGN KEY ("review_id") REFERENCES "public"."pr_reviews"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pr_comments" ADD CONSTRAINT "fk_pr_comments_author_id" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pr_comments" ADD CONSTRAINT "fk_pr_comments_parent_id" FOREIGN KEY ("parent_id") REFERENCES "public"."pr_comments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pr_reviews" ADD CONSTRAINT "fk_pr_reviews_pull_request_id" FOREIGN KEY ("pull_request_id") REFERENCES "public"."pull_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pr_reviews" ADD CONSTRAINT "fk_pr_reviews_reviewer_id" FOREIGN KEY ("reviewer_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_pr_comments_pull_request_id_created_at" ON "pr_comments" USING btree ("pull_request_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_pr_comments_review_id" ON "pr_comments" USING btree ("review_id");--> statement-breakpoint
CREATE INDEX "idx_pr_comments_author_id" ON "pr_comments" USING btree ("author_id");--> statement-breakpoint
CREATE INDEX "idx_pr_comments_parent_id" ON "pr_comments" USING btree ("parent_id");--> statement-breakpoint
CREATE INDEX "idx_pr_reviews_pull_request_id_submitted_at" ON "pr_reviews" USING btree ("pull_request_id","submitted_at");--> statement-breakpoint
CREATE INDEX "idx_pr_reviews_reviewer_id" ON "pr_reviews" USING btree ("reviewer_id");