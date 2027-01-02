CREATE TABLE "issue_embeddings" (
	"issue_id" uuid NOT NULL,
	"embedding" vector(768) NOT NULL,
	"model" text NOT NULL,
	"content_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pk_issue_embeddings" PRIMARY KEY("issue_id")
);
--> statement-breakpoint
ALTER TABLE "issue_embeddings" ADD CONSTRAINT "fk_issue_embeddings_issue_id" FOREIGN KEY ("issue_id") REFERENCES "public"."issues"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_issue_embeddings_embedding" ON "issue_embeddings" USING hnsw ("embedding" vector_cosine_ops);