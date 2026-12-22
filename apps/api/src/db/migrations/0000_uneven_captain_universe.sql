CREATE TABLE "app_metadata" (
	"key" text NOT NULL,
	"value" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pk_app_metadata" PRIMARY KEY("key"),
	CONSTRAINT "ck_app_metadata_key_not_blank" CHECK (length(trim("app_metadata"."key")) > 0)
);
