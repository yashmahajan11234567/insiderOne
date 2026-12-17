# Job board starter

A small job board for an insiderOne work sample. It is made up: the jobs and
companies are not real.

## Run it

You need Node 20 or newer. There are no packages to install.

```
npm start      # then open http://localhost:3000
npm test       # runs the tests in test/
```

## What is here

- `server.js`: the web server. `GET /api/jobs?q=` lists jobs, `GET /` serves the page.
- `lib/jobs.js`: reading and searching the jobs. Pure functions.
- `jobs.json`: the jobs.
- `public/`: the page and its script.
- `test/`: tests, using Node's built-in test runner.

## Your task

See the work sample brief on insiderOne: add saved jobs (save, list, remove),
with tests, and add a short section to this README about what you built.

## What I built

Added a "saved jobs" feature so students can bookmark jobs they like and come back to them:

- **Save/Unsave button** on each job in the list (toggles between "Save" and "Unsave")
- **Saved jobs section** on the same page, showing all saved jobs with full details
- **Remove button** on each saved job to take it off the list
- **Server API**: `POST /api/saved` with `{ "jobId": "..." }`, `GET /api/saved`, `DELETE /api/saved/:jobId`
- **Persistence**: saved jobs are stored in `saved.json` on the server, so they survive page reloads and server restarts

### How to run

```bash
npm start      # then open http://localhost:3000
npm test       # runs all tests (unit + integration)
```

### API behaviour

| Request | Success | Error cases |
|---|---|---|
| `GET /api/saved` | 200 + JSON array of saved jobs | — |
| `POST /api/saved` | 201 + saved job object | 400: missing/empty/non-string/unknown jobId, malformed JSON |
| `POST /api/saved` (duplicate) | 200 + `"message": "already saved"` | — |
| `DELETE /api/saved/:jobId` | 200 + removed job object | 404: not saved; 400: unknown jobId |

### Decision: file-based persistence

Saved jobs are stored in a single JSON file (`saved.json`) rather than a database. This satisfies the "no database, stays saved on reload" requirement with zero dependencies and keeps the code simple and testable. Writes are atomic (`.tmp` + `rename`) and serialized through a promise queue so concurrent requests can't lose updates. The trade-off is that it's single-process only, which is fine for this dev server.

### What I would do next

- Add client-side optimistic updates so the Save button flips instantly instead of waiting for the API
- Add unit tests for the frontend (`public/app.js`)
- Add pagination/filtering to the saved jobs list if it grows large
- Consider a database if multiple server instances need to share saved jobs

---

### Tool disclosure

This feature was implemented with the assistance of the Hermes coding agent (AI). The agent wrote the implementation of `lib/saved.js`, the saved-jobs API routes in `server.js`, the frontend changes in `public/index.html` and `public/app.js`, and the test suite in `test/saved.test.js`. I reviewed all generated code, ran the test suite, verified the API endpoints with `curl`, and confirmed end-to-end behaviour in a real browser before submitting.

