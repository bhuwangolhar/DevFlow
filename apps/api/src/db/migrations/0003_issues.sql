CREATE TABLE "issue_labels" (
	"issue_id" uuid NOT NULL,
	"label_id" uuid NOT NULL,
	CONSTRAINT "pk_issue_labels" PRIMARY KEY("issue_id","label_id")
);
--> statement-breakpoint
CREATE TABLE "issues" (
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"title" text NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"state_id" uuid NOT NULL,
	"priority" text DEFAULT 'medium' NOT NULL,
	"assignee_id" uuid,
	"reporter_id" uuid NOT NULL,
	"board_rank" text COLLATE "C" NOT NULL,
	"closed_at" timestamp with time zone,
	"search_vector" "tsvector" GENERATED ALWAYS AS (setweight(to_tsvector('english', "issues"."title"), 'A') || setweight(to_tsvector('english', "issues"."body"), 'B')) STORED,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pk_issues" PRIMARY KEY("id"),
	CONSTRAINT "uq_issues_project_id_number" UNIQUE("project_id","number"),
	CONSTRAINT "ck_issues_title_not_blank" CHECK (length(trim("issues"."title")) > 0),
	CONSTRAINT "ck_issues_priority" CHECK ("issues"."priority" in ('low', 'medium', 'high', 'urgent'))
);
--> statement-breakpoint
ALTER TABLE "workflow_states" ADD CONSTRAINT "uq_workflow_states_project_id_id" UNIQUE("project_id","id");--> statement-breakpoint
ALTER TABLE "issue_labels" ADD CONSTRAINT "fk_issue_labels_issue_id" FOREIGN KEY ("issue_id") REFERENCES "public"."issues"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issue_labels" ADD CONSTRAINT "fk_issue_labels_label_id" FOREIGN KEY ("label_id") REFERENCES "public"."labels"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issues" ADD CONSTRAINT "fk_issues_project_id" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issues" ADD CONSTRAINT "fk_issues_state_id" FOREIGN KEY ("project_id","state_id") REFERENCES "public"."workflow_states"("project_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issues" ADD CONSTRAINT "fk_issues_assignee_id" FOREIGN KEY ("project_id","assignee_id") REFERENCES "public"."project_members"("project_id","user_id") ON DELETE set null ("assignee_id") ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issues" ADD CONSTRAINT "fk_issues_reporter_id" FOREIGN KEY ("reporter_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_issue_labels_label_id" ON "issue_labels" USING btree ("label_id");--> statement-breakpoint
CREATE INDEX "idx_issues_project_id_state_id_board_rank" ON "issues" USING btree ("project_id","state_id","board_rank");--> statement-breakpoint
CREATE INDEX "idx_issues_project_id_created_at_id" ON "issues" USING btree ("project_id","created_at","id");--> statement-breakpoint
CREATE INDEX "idx_issues_project_id_assignee_id" ON "issues" USING btree ("project_id","assignee_id");--> statement-breakpoint
CREATE INDEX "idx_issues_reporter_id" ON "issues" USING btree ("reporter_id");--> statement-breakpoint
CREATE INDEX "idx_issues_search_vector" ON "issues" USING gin ("search_vector");