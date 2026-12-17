# Deployment Flow

## Local development (Node.js)
```bash
npm start        # start server on http://localhost:3000
npm test         # run all 31 tests
```

## Local development (Docker)
```bash
docker-compose up --build   # build and start
docker-compose down         # stop
```

## Cloudflare local development (prerequisites: Wrangler installed)
```bash
cd cloudflare
npm install                 # install wrangler
npx wrangler dev            # start local Worker with local D1
```

## GitHub Actions CI (`.github/workflows/test.yml`)
- Triggers: push/PR to `master`
- Steps: checkout → setup Node → `npm test` → Docker build → secret/generated file scan

## Cloudflare deployment (`.github/workflows/deploy-cloudflare.yml`)
- Triggers: push to `master` or manual dispatch
- Steps: checkout → setup Node → `npm test` → install Wrangler → authenticate via `CLOUDFLARE_API_TOKEN` → deploy Worker + D1 migrations
- Secrets required: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`
- Permissions: `contents: read`, `deployments: write`

## Deployment sequence (after Cloudflare account connection)
1. Connect Cloudflare account (`wrangler login` or set `CLOUDFLARE_API_TOKEN`)
2. Create D1 database (`wrangler d1 create insiderone-saved-jobs`)
3. Replace `database_id` placeholder in `cloudflare/wrangler.toml` with real ID
4. Apply D1 migration (`wrangler d1 migrations apply`)
5. Deploy Worker (`wrangler deploy`)
6. Verify Worker responds at the assigned route
