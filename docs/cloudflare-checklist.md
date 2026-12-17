# Cloudflare Connection and Deployment Checklist

## Prerequisites (obtain before starting)
- [ ] Cloudflare account (free tier)
- [ ] Cloudflare API token with Workers and D1 permissions
- [ ] Cloudflare Account ID

## GitHub Secrets (configure in repo Settings → Secrets and variables → Actions)
- [ ] `CLOUDFLARE_API_TOKEN` — Cloudflare API token
- [ ] `CLOUDFLARE_ACCOUNT_ID` — Cloudflare account ID

## Step 1 — Connect Cloudflare account
- [ ] Run `wrangler login` locally, or ensure `CLOUDFLARE_API_TOKEN` is set in GitHub Secrets
- [ ] Verify `CLOUDFLARE_ACCOUNT_ID` is correct

## Step 2 — Create D1 database
- [ ] Run `wrangler d1 create insiderone-saved-jobs` (or via Cloudflare dashboard)
- [ ] Record the returned `database_id` (UUID)

## Step 3 — Update Wrangler configuration
- [ ] Replace `database_id` placeholder in `cloudflare/wrangler.toml` with the real database ID
- [ ] Confirm `binding = "SAVED_JOBS_DB"` matches the Worker code

## Step 4 — Apply D1 migration
- [ ] Run `wrangler d1 migrations apply insiderone-saved-jobs`
- [ ] Verify `saved_jobs` table exists

## Step 5 — Deploy Worker
- [ ] Run `wrangler deploy` (or trigger GitHub Actions `deploy-cloudflare.yml`)
- [ ] Verify Worker responds at the assigned route

## Step 6 — Post-deployment verification
- [ ] `GET /api/jobs` returns the 8 jobs
- [ ] `POST /api/saved` saves a job (201)
- [ ] `GET /api/saved` returns saved jobs
- [ ] `DELETE /api/saved/:id` removes a saved job
- [ ] Duplicate save returns 200 "already saved"
- [ ] Unknown job ID returns 400
- [ ] Original Node.js test suite still passes (31/31)

## What remains blocked until Cloudflare account connection
- Wrangler authentication
- Remote D1 database creation
- `database_id` placeholder replacement
- Cloudflare Worker deployment
- GitHub Actions deploy workflow execution
