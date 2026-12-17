# Architecture Overview

## Original Node.js application (assignment)
- `server.js` — built-in `http` server, zero npm dependencies
- `lib/jobs.js` — `loadJobs`, `searchJobs`, `findJob` (pure functions)
- `lib/saved.js` — atomic persistence layer (write queue, corrupt-file protection)
- `jobs.json` — 8 fictitious job records
- `public/` — semantic HTML, token-based CSS, vanilla JS frontend
- `test/` — Node built-in test runner, 31 tests
- Persistence: `saved.json` via atomic `.tmp` + `rename` + serialized write queue

## Docker deployment (`Dockerfile`, `docker-compose.yml`)
- Base: `node:20-alpine`
- Non-root user: `appuser`
- Exposed port: 3000
- Persistence: volume mount `/app/saved.json`
- Health check: `GET /api/saved`

## Cloudflare deployment (`cloudflare/`)
- **Cloudflare Workers**: HTTP API, same REST contract as Node.js app
- **Cloudflare D1**: `saved_jobs` table (`job_id` PRIMARY KEY, `created_at`)
- **Workers Static Assets**: frontend delivery from `public/`
- **Wrangler**: local dev and deployment
- Config: `cloudflare/wrangler.toml` with explicit placeholder `database_id`

## Data flow
```
Client (browser)
    │ HTTPS
    ▼
Cloudflare Workers API ─────┐
    │                       ▼
    └──► D1 (saved_jobs)   Node.js server ──► saved.json
```

## Component boundaries
- Original Node.js app: unchanged, zero dependencies, JSON file persistence
- Cloudflare Worker: separate deployment target, D1 persistence, embedded jobs data
- Both share the same API contract and frontend (`public/`)
