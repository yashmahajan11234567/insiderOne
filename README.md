# Job board

A lightweight Node.js job board with persistent saved jobs, REST APIs, automated tests, and CI.
The jobs and companies are fictitious — this is a work-sample demonstration, not a real job board.

## Main features

- Browse and search internship listings by title, company, or location
- Save and unsave jobs; saved jobs persist across page reloads and server restarts
- Remove saved jobs from the saved list
- Loading, empty, and error states for the saved-jobs section
- Responsive layout for desktop, tablet, and mobile
- Keyboard-accessible controls with visible focus states

## Technology stack

- Node.js (>=20) — built-in `http` server, zero npm dependencies
- Vanilla JavaScript (ES modules) for the frontend
- Node built-in test runner (`node --test`) for all tests
- JSON file (`saved.json`) for persistence — no database

## Project architecture

```
job-board-starter/
├── .github/workflows/test.yml   # GitHub Actions CI (runs `npm test` on master)
├── .gitignore                   # Excludes node_modules/ and saved.json
├── jobs.json                    # 8 fictitious job records
├── lib/
│   ├── jobs.js                  # loadJobs, searchJobs, findJob (pure functions)
│   └── saved.js                 # Atomic persistence layer (write queue, corrupt-file protection)
├── package.json                 # npm start / npm test, Node >=20
├── public/
│   ├── index.html               # Semantic HTML, token-based CSS, responsive
│   └── app.js                   # Vanilla JS frontend: fetch, save/unsave, debounced search
├── server.js                    # HTTP server: GET /api/jobs, GET/POST/DELETE /api/saved
├── README.md
└── test/
    ├── jobs.test.js             # Unit tests for jobs module
    └── saved.test.js            # Unit + integration tests, incl. server restart persistence
```

## Installation

You need Node 20 or newer. There are no packages to install — the project uses only Node.js built-in modules.

```bash
# Clone or download the project, then:
npm install   # no-op; zero dependencies
```

## Running instructions

```bash
npm start     # starts the server on http://localhost:3000
```

Open `http://localhost:3000` in a browser.

## Testing instructions

```bash
npm test      # runs all 36 tests (unit + integration)
```

Tests cover: job loading and search, saved-jobs persistence (save, unsave, duplicate, unknown ID, corrupt storage, empty/whitespace storage, concurrent operations), genuine server-restart persistence across two separate server instances, request body size limits (413), CORS preflight (204), and empty-file first-save recovery.

## API documentation

| Request | Success | Error cases |
|---------|---------|-------------|
| `GET /api/jobs?q=` | 200 + JSON array of jobs (filtered by search) | — |
| `GET /api/saved` | 200 + JSON array of saved jobs | — |
| `POST /api/saved` | 201 + saved job object | 400: missing/empty/non-string/unknown jobId, malformed JSON; 413: body too large |
| `POST /api/saved` (duplicate) | 200 + `"message": "already saved"` | — |
| `DELETE /api/saved/:jobId` | 200 + removed job object | 404: not saved; 400: unknown jobId |

## Persistence design and technical decisions

Saved jobs are stored in a single JSON file (`saved.json`) on the server rather than a database. This satisfies the "no database, stays saved on reload" requirement with zero dependencies.

- **Atomic writes**: content is written to a `.tmp` file next to the storage file, then renamed over it — no partial writes.
- **Serialized write queue**: concurrent save/remove requests are processed one at a time so no update is lost.
- **Corrupt-file protection**: `loadSaved` never throws; corrupt or non-array JSON returns an empty list with `corrupt: true` and leaves the file untouched. `saveJob` and `removeJob` refuse to overwrite corrupt storage.
- **Trade-off**: single-process only — fine for this dev server.

## Known limitations

- Single-process file storage; multiple server instances cannot share saved jobs
- No client-side optimistic updates — Save/Unsave waits for the API response
- Search fires after a 150ms debounce; no server-side search indexing
- Browser (end-to-end) tests are in `e2e/` — run with `npm run test:e2e`

## Future improvements

- Client-side optimistic updates for instant Save/Unsave feedback
- Frontend unit tests for `public/app.js`
- Pagination for the saved jobs list if it grows large
- Database backend if multiple server instances need shared saved jobs

## AI tool disclosure

This project was implemented and refined with the assistance of the Hermes coding agent (AI). The agent wrote the saved-jobs persistence layer (`lib/saved.js`), the saved-jobs API routes (`server.js`), the frontend (`public/index.html`, `public/app.js`), and the test suite (`test/saved.test.js`, `test/jobs.test.js`). All code was reviewed, the full test suite was executed (31/31 passing), and the application was verified in a real browser. The UI refinements in this version (token-based CSS, semantic HTML, accessible labels, search debounce, focus states) were designed and implemented by the agent and reviewed against the antislop-ui and apple-hig design skills.

## Docker

The application is containerized for consistent local and CI builds.

### Dockerfile
Multi-stage is unnecessary; a single production stage uses `node:20-alpine`, runs as a non-root user, and exposes port 3000. `saved.json` is declared as a volume so saved jobs persist across container restarts.

### .dockerignore
Excludes `.git`, `node_modules/`, `saved.json`, logs, and development files from the image.

### docker-compose.yml
Maps host port 3000 to the container and persists `saved.json` via a named Docker volume (`saved-data:/app/saved.json`) so saved jobs survive container restarts. A named volume always creates a file (never a directory) at the target path.

```bash
docker-compose up --build   # build and start
docker-compose down         # stop and remove containers
```

## Cloudflare deployment (`cloudflare/`)

A separate Cloudflare deployment target under `cloudflare/` provides the same REST API on Cloudflare Workers with D1 persistence. The original Node.js application is unchanged.

### Architecture
- **Cloudflare Workers**: HTTP API (`GET/POST/DELETE /api/saved`, `GET /api/jobs`)
- **Cloudflare D1**: Persistent saved-job data
- **Workers Static Assets**: frontend delivery (reuses `public/`)
- **Wrangler**: local development and deployment

### Files
- \`cloudflare/wrangler.toml\` — Wrangler config with D1 database binding configured (database: \`insiderone-saved-jobs\`, binding: \`SAVED_JOBS_DB\`, database ID set)
- `cloudflare/src/index.js` — Worker source implementing the same API contract; job data imported from the shared `jobs.json`
- `cloudflare/schema.sql` — D1 schema
- `cloudflare/migrations/0001_initial.sql` — D1 migration
- `cloudflare/package.json` — wrangler dev dependency

### Required GitHub secrets (configured in repo Settings → Secrets and variables → Actions)
- `CLOUDFLARE_API_TOKEN` — Cloudflare API token with Workers and D1 permissions
- `CLOUDFLARE_ACCOUNT_ID` — your Cloudflare account ID

### Free-tier considerations
- Cloudflare Workers free tier: 100,000 requests/day
- D1 free tier: up to 5 databases, 5 GB storage, 1,000,000 reads/day, 100,000 writes/day
- Verify current official limits before production use; do not assume free-tier availability

### Deployment

Deployment has been completed. The Worker is live on Cloudflare Workers at:

**https://insiderone-saved-jobs.hitoyash1130.workers.dev**

The Cloudflare deployment workflow (`.github/workflows/deploy-cloudflare.yml`) runs on push to `master` or manual dispatch, builds, tests, authenticates via GitHub Secrets, applies D1 migrations remotely, and deploys the Worker.

Authentication uses `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` environment variables (Wrangler reads these automatically). Do not use `wrangler login --api-token` — that command does not exist; `wrangler login` uses browser OAuth.

### Accessing the application

Two deployment targets exist. They are independent and do not share data:

| Target | URL / entry point | Persistence |
|---|---|---|
| Original Node.js app | `http://localhost:3000` (run `npm start`) | `saved.json` on disk |
| Cloudflare Worker | **https://insiderone-saved-jobs.hitoyash1130.workers.dev** | Cloudflare D1 |

API endpoints are identical on both targets:

| Request | Success | Error cases |
|---|---|---|
| `GET /api/jobs?q=` | 200 + JSON array of jobs | — |
| `GET /api/saved` | 200 + JSON array of saved jobs | — |
| `POST /api/saved` | 201 + saved job object | 400: missing/empty/non-string/unknown jobId, malformed JSON; 413: body too large |
| `OPTIONS /api/*` | 204 + CORS headers (when origin is allowed) | — |
| `DELETE /api/saved/:jobId` | 200 + removed job object | 404: not saved; 400: unknown jobId |

The Cloudflare Worker frontend (served from `public/`) is available at the Worker root URL (`/`).

## Security considerations

- No API keys, access tokens, passwords, or secrets are stored in source code.
- `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` must be set as GitHub Secrets, never committed.
- `saved.json` and `node_modules/` are excluded via `.gitignore`.
- All commit identities are neutral (`Hermes Agent <hermes-agent@users.noreply.github.com>`).


