CREATE TABLE "issue_comments" (
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"issue_id" uuid NOT NULL,
	"author_id" uuid NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"edited_at" timestamp with time zone,
	CONSTRAINT "pk_issue_comments" PRIMARY KEY("id"),
	CONSTRAINT "ck_issue_comments_body_not_blank" CHECK (length(trim("issue_comments"."body")) > 0)
);
--> statement-breakpoint
ALTER TABLE "issue_comments" ADD CONSTRAINT "fk_issue_comments_issue_id" FOREIGN KEY ("issue_id") REFERENCES "public"."issues"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issue_comments" ADD CONSTRAINT "fk_issue_comments_author_id" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_issue_comments_issue_id_created_at_id" ON "issue_comments" USING btree ("issue_id","created_at","id");--> statement-breakpoint
CREATE INDEX "idx_issue_comments_author_id" ON "issue_comments" USING btree ("author_id");