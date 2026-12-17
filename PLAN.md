# Execution Plan — insiderOne DevOps Preparation

## Current state (verified)
- Repository: https://github.com/yashmahajan11234567/insiderOne (public)
- Branch: `master` (set as GitHub default branch)
- Working tree: clean
- Commits: 3, all neutral identity, `b2b0b2d` preserved
- Tests: 31/31 passing
- Tooling: Docker 29.10.1 available; Wrangler NOT available

## Phases

### Phase 0 — GitHub verification (COMPLETE)
- Default branch set to `master` via GitHub API
- `origin/master` synchronized
- `b2b0b2d` unchanged; all commit identities neutral
- Working tree clean

### Phase 1 — Docker implementation (IN PROGRESS)
- `Dockerfile`: Node 20 alpine, non-root user, expose 3000, volume for saved.json
- `.dockerignore`: exclude .git, node_modules, saved.json, logs
- `docker-compose.yml`: volume mount for saved.json persistence across restarts
- Verify: build, start, save, restart, persist, remove, tests

### Phase 2 — GitHub Actions CI improvements
- Extend CI: Docker build + secret/generated-file scan
- Pin third-party actions to stable versions
- Least-privilege permissions

### Phase 3 — Cloudflare architecture (`cloudflare/`)
- Worker source: GET/POST/DELETE /api/saved + GET /api/jobs
- D1 schema + migrations
- Wrangler config with explicit placeholders (no remote IDs claimed)
- Local dev instructions

### Phase 4 — Local Cloudflare testing
- Docker validation (Wrangler unavailable; document gap)
- Original test suite still passes

### Phase 5 — Deployment preparation
- GitHub Actions workflow for Cloudflare deployment (manual/branch trigger)
- Document required secrets (never create dummy credentials)

### Phase 6 — Documentation
- README updates (Docker, Cloudflare, secrets, free-tier)
- `docs/`: architecture, deployment flow, local testing, Cloudflare checklist

### Phase 7 — Final audit, commit, push
- Independent audit, fix issues, commit with neutral identity, push to origin

## Stopping point
- Do not run `wrangler login`, create remote D1, or deploy to Cloudflare
- Stop when next action requires Cloudflare account connection/authorization
