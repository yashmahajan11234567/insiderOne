-- D1 schema for the Saved Jobs Cloudflare Worker.
-- Creates the saved_jobs table used to persist saved job IDs.
--
-- Applied via: wrangler d1 execute <DB_NAME> --file=schema.sql
-- or via migration: wrangler d1 migrations apply

CREATE TABLE IF NOT EXISTS saved_jobs (
  job_id TEXT PRIMARY KEY NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_saved_jobs_created_at ON saved_jobs(created_at);
