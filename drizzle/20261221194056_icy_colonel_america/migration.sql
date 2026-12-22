CREATE TABLE "mocks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"workspace_id" uuid NOT NULL,
	"method" text NOT NULL,
	"path" text NOT NULL,
	"status_code" integer NOT NULL,
	"headers" jsonb NOT NULL,
	"body" jsonb NOT NULL,
	"delay_ms" integer DEFAULT 0 NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mocks_method_check" CHECK ("method" IN ('GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS')),
	CONSTRAINT "mocks_status_code_check" CHECK ("status_code" BETWEEN 100 AND 599),
	CONSTRAINT "mocks_delay_ms_check" CHECK ("delay_ms" BETWEEN 0 AND 5000),
	CONSTRAINT "mocks_path_check" CHECK ("path" LIKE '/%' AND position('?' in "path") = 0 AND position('#' in "path") = 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "mocks_workspace_method_path_unique" ON "mocks" ("workspace_id","method","path");--> statement-breakpoint
ALTER TABLE "mocks" ADD CONSTRAINT "mocks_workspace_id_workspaces_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE;