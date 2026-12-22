CREATE TABLE "request_logs" (
	"id" bigserial PRIMARY KEY,
	"workspace_id" uuid NOT NULL,
	"mock_id" uuid,
	"method" text NOT NULL,
	"path" text NOT NULL,
	"status_code" integer NOT NULL,
	"response_time_ms" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "request_logs_status_code_check" CHECK ("status_code" BETWEEN 100 AND 599),
	CONSTRAINT "request_logs_response_time_ms_check" CHECK ("response_time_ms" >= 0),
	CONSTRAINT "request_logs_path_check" CHECK ("path" LIKE '/%' AND position('?' in "path") = 0 AND position('#' in "path") = 0)
);
--> statement-breakpoint
CREATE INDEX "request_logs_workspace_created_idx" ON "request_logs" ("workspace_id","created_at");--> statement-breakpoint
CREATE INDEX "request_logs_workspace_method_idx" ON "request_logs" ("workspace_id","method");--> statement-breakpoint
CREATE INDEX "request_logs_workspace_status_idx" ON "request_logs" ("workspace_id","status_code");--> statement-breakpoint
ALTER TABLE "request_logs" ADD CONSTRAINT "request_logs_workspace_id_workspaces_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "request_logs" ADD CONSTRAINT "request_logs_mock_id_mocks_id_fkey" FOREIGN KEY ("mock_id") REFERENCES "mocks"("id") ON DELETE SET NULL;