CREATE TABLE "branch_protection_rules" (
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"branch_pattern" text NOT NULL,
	"required_approvals" integer DEFAULT 0 NOT NULL,
	"required_check_names" text[] DEFAULT '{}' NOT NULL,
	"dismiss_stale_reviews" boolean DEFAULT false NOT NULL,
	"block_on_changes_requested" boolean DEFAULT true NOT NULL,
	CONSTRAINT "pk_branch_protection_rules" PRIMARY KEY("id"),
	CONSTRAINT "uq_branch_protection_rules_project_id_branch_pattern" UNIQUE("project_id","branch_pattern"),
	CONSTRAINT "ck_branch_protection_rules_approvals" CHECK ("branch_protection_rules"."required_approvals" between 0 and 6)
);
--> statement-breakpoint
ALTER TABLE "branch_protection_rules" ADD CONSTRAINT "fk_branch_protection_rules_project_id" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;