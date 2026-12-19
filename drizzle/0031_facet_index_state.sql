CREATE TABLE "facet_index_state" (
	"url" text PRIMARY KEY NOT NULL,
	"indexable" boolean NOT NULL,
	"below_since" timestamp with time zone,
	"last_count" integer NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
