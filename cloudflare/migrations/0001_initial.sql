-- Migration 0001: Create saved_jobs table.
-- Applied via: wrangler d1 migrations apply

CREATE TABLE IF NOT EXISTS saved_jobs (
  job_id TEXT PRIMARY KEY NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_saved_jobs_created_at ON saved_jobs(created_at);
