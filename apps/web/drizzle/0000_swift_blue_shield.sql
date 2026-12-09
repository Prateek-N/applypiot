CREATE TABLE "answer_bank" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"canonical_question" text NOT NULL,
	"aliases" text[] DEFAULT '{}'::text[] NOT NULL,
	"answer" text DEFAULT '' NOT NULL,
	"answer_type" text DEFAULT 'text' NOT NULL,
	"sensitive" boolean DEFAULT false NOT NULL,
	"auto_ok" boolean DEFAULT false NOT NULL,
	"source" text DEFAULT 'me' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "applications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"job_id" uuid NOT NULL,
	"resume_version_id" uuid,
	"cover_letter" text,
	"answers" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"submitted_by" text NOT NULL,
	"submitted_at" timestamp with time zone,
	"screenshot_url" text,
	"confirmation_text" text,
	"error" text
);
--> statement-breakpoint
CREATE TABLE "automation_settings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"auto_submit" boolean DEFAULT false NOT NULL,
	"daily_cap" integer DEFAULT 15 NOT NULL,
	"min_score" integer DEFAULT 75 NOT NULL,
	"window_start" text DEFAULT '01:00' NOT NULL,
	"window_end" text DEFAULT '05:00' NOT NULL,
	"timezone" text DEFAULT 'America/New_York' NOT NULL,
	"kill_switch" boolean DEFAULT false NOT NULL,
	"per_site_submit" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"next_run_after" timestamp with time zone,
	"window_override_until" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "cron_state" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"name" text NOT NULL,
	"cursor" integer DEFAULT 0 NOT NULL,
	"run_id" text,
	"last_run_at" timestamp with time zone,
	"last_result" jsonb,
	CONSTRAINT "cron_state_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "email_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"gmail_id" text NOT NULL,
	"from" text NOT NULL,
	"subject" text NOT NULL,
	"received_at" timestamp with time zone,
	"classified_as" text,
	"confidence" real,
	"suspicious" boolean DEFAULT false NOT NULL,
	"job_id" uuid
);
--> statement-breakpoint
CREATE TABLE "events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"job_id" uuid,
	"type" text NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "extension_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"token_hash" text NOT NULL,
	"label" text,
	"last_seen" timestamp with time zone,
	"revoked" boolean DEFAULT false NOT NULL,
	CONSTRAINT "extension_tokens_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "integrations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"provider" text NOT NULL,
	"account_email" text,
	"refresh_token_enc" text NOT NULL,
	"scopes" text[] DEFAULT '{}'::text[] NOT NULL,
	"last_sync_at" timestamp with time zone,
	CONSTRAINT "integrations_provider_unique" UNIQUE("provider")
);
--> statement-breakpoint
CREATE TABLE "jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"source" text NOT NULL,
	"external_id" text,
	"dedupe_key" text NOT NULL,
	"url_key" text,
	"company" text NOT NULL,
	"title" text NOT NULL,
	"location" text,
	"remote" boolean,
	"salary_min" integer,
	"salary_max" integer,
	"description" text,
	"apply_url" text NOT NULL,
	"ats_type" text DEFAULT 'other' NOT NULL,
	"posted_at" timestamp with time zone,
	"score" integer,
	"score_reasons" jsonb,
	"scam_flag" boolean DEFAULT false NOT NULL,
	"scam_reasons" text[] DEFAULT '{}'::text[] NOT NULL,
	"status" text DEFAULT 'found' NOT NULL,
	"queue" text DEFAULT 'none' NOT NULL,
	"review_reason" text,
	"lease_until" timestamp with time zone,
	"attempts" integer DEFAULT 0 NOT NULL,
	"scored_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "pairing_codes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"code_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used" boolean DEFAULT false NOT NULL,
	CONSTRAINT "pairing_codes_code_hash_unique" UNIQUE("code_hash")
);
--> statement-breakpoint
CREATE TABLE "preferences" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"titles" text[] DEFAULT '{}'::text[] NOT NULL,
	"seniority" text[] DEFAULT '{}'::text[] NOT NULL,
	"locations" text[] DEFAULT '{}'::text[] NOT NULL,
	"remote_ok" boolean DEFAULT true NOT NULL,
	"min_salary" integer,
	"include_companies" text[] DEFAULT '{}'::text[] NOT NULL,
	"exclude_companies" text[] DEFAULT '{}'::text[] NOT NULL,
	"exclude_keywords" text[] DEFAULT '{}'::text[] NOT NULL,
	"watchlist" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"jsearch_queries" text[] DEFAULT '{}'::text[] NOT NULL,
	"jsearch_country" text DEFAULT 'us' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "profile" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"data" jsonb NOT NULL,
	"tone_profile" jsonb,
	"tone_sample" text,
	"tone_approved" boolean DEFAULT false NOT NULL,
	"writing_samples" text[] DEFAULT '{}'::text[] NOT NULL,
	"banned_phrases" text[] DEFAULT '{}'::text[] NOT NULL,
	"salary_min" integer,
	"salary_max" integer,
	"salary_currency" text DEFAULT 'USD' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "resume_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"label" text NOT NULL,
	"tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"file_url" text NOT NULL,
	"filename" text NOT NULL,
	"content_type" text NOT NULL,
	"parsed_text" text,
	"is_default" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_resume_version_id_resume_versions_id_fk" FOREIGN KEY ("resume_version_id") REFERENCES "public"."resume_versions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_messages" ADD CONSTRAINT "email_messages_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "answer_bank_question_idx" ON "answer_bank" USING btree ("canonical_question");--> statement-breakpoint
CREATE INDEX "applications_job_idx" ON "applications" USING btree ("job_id");--> statement-breakpoint
CREATE INDEX "applications_submitted_idx" ON "applications" USING btree ("submitted_at");--> statement-breakpoint
CREATE UNIQUE INDEX "email_gmail_id_idx" ON "email_messages" USING btree ("gmail_id");--> statement-breakpoint
CREATE INDEX "events_job_idx" ON "events" USING btree ("job_id");--> statement-breakpoint
CREATE INDEX "events_type_created_idx" ON "events" USING btree ("type","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "jobs_dedupe_key_idx" ON "jobs" USING btree ("dedupe_key");--> statement-breakpoint
CREATE INDEX "jobs_url_key_idx" ON "jobs" USING btree ("url_key");--> statement-breakpoint
CREATE INDEX "jobs_queue_status_idx" ON "jobs" USING btree ("queue","status");--> statement-breakpoint
CREATE INDEX "jobs_created_idx" ON "jobs" USING btree ("created_at");