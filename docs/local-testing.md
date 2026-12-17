# Local Testing Guide

## Node.js test suite
```bash
npm test
```
Expected: 31/31 passing. Covers job loading/search, saved persistence (save, unsave, duplicate, unknown ID, corrupt storage, concurrency), and genuine server-restart persistence.

## Manual Node.js smoke test
```bash
npm start
# Open http://localhost:3000 in a browser
# Test: search, save, unsave, remove, refresh persistence
```

## Docker validation (when Docker daemon is available)
```bash
docker-compose up --build
# 1. Container starts and responds on http://localhost:3000
# 2. Save a job via the UI
# 3. docker-compose restart job-board
# 4. Confirm saved job remains available
# 5. Remove the saved job
# 6. Confirm removal persisted
docker-compose down
```

## Cloudflare local development (Wrangler not installed in this environment)
Wrangler is not available locally, so `wrangler dev` and local D1 testing could not be executed. The Cloudflare Worker source (`cloudflare/src/index.js`) passed Node.js syntax validation, and `wrangler.toml` passed TOML validation.

When Wrangler is available:
```bash
cd cloudflare
npm install
npx wrangler dev
# Test: GET /api/jobs, POST /api/saved, GET /api/saved, DELETE /api/saved/:id
```

## What was NOT verified (requires remote access)
- Wrangler authentication (`wrangler login`)
- Remote D1 database creation
- Cloudflare Worker deployment
- GitHub Actions `deploy-cloudflare.yml` execution
