# Project Improvement Roadmap — insiderOne / job-board-starter

**Source:** `PROJECT_INDEPENDENT_AUDIT.md` (complete audit findings)
**Branch:** `master`
**Status:** AUDIT AND RECOMMENDATION PHASE — no implementation to begin until approved

---

## How to Read This Roadmap

Each finding carries an ID, category, severity, the exact evidence (file:line or behavior), the proposed improvement, expected benefit, complexity, and dependencies. IDs are stable across the audit and this roadmap.

**Priorities:**
- **P0** — Critical corrections: broken functionality, deployment-breaking bugs, misleading UI state. Do first.
- **P1** — High-value improvements: data integrity, architecture, security hardening, major UX fixes.
- **P2** — Refinements: accessibility, visual polish, DX, code cleanup.
- **P3** — Optional future features: product enhancements, not required for a credible release.

---

## P0 — Critical Corrections (do these first)

### P0-1 — Docker `saved.json` volume mount breaks when file is absent

| Field | Value |
|-------|-------|
| Category | Bug / Deployment |
| Severity | Critical |
| Problem | `docker-compose.yml` mounts `./saved.json:/app/saved.json`. If `saved.json` doesn't exist on the host, Docker creates a **directory** at that mount point. The Node app then fails with `EISDIR` when it tries to `readFile(saved.json)`. `docker-compose up` does not start. |
| Evidence | `docker-compose.yml` line 16; Node `readFile` on a directory throws `EISDIR` |
| Proposed improvement | Document that `saved.json` must exist (`touch saved.json`) before `docker-compose up`, OR switch to a named Docker volume with an entrypoint that initializes the file if missing |
| Expected benefit | `docker-compose up --build` reliably starts; saved jobs persist across restarts |
| Complexity | Low |
| Dependencies | None |

### P0-2 — Quick-filter multi-selection is visually active but functionally single-select

| Field | Value |
|-------|-------|
| Category | Bug / UX |
| Severity | Critical |
| Problem | Clicking multiple quick-filter chips (e.g., "Remote" + "Internship") toggles all of them to `active` visually, but `currentFilters.quickFilter` is set to `activeFilters[activeFilters.length - 1]` — only the **last** chip's filter applies. The user believes multiple filters are active when only one is. |
| Evidence | `public/app.js` lines 396-407 (`activeFilters.length === 1 ? ... : activeFilters[activeFilters.length - 1]`) |
| Proposed improvement | Either (a) enforce single-select visually — deactivate all other chips when one is clicked — or (b) implement true multi-filter with OR logic across chips and update `filterJobs()` accordingly |
| Expected benefit | Filter behavior matches visual state; no user confusion |
| Complexity | Low |
| Dependencies | None |

### P0-3 — "Clear Filters" chip activates itself as an active filter

| Field | Value |
|-------|-------|
| Category | Bug / UX |
| Severity | Critical |
| Problem | The `clear-filters` chip has no `data-quick-filter` attribute, so `chip.dataset.quickFilter` is `undefined`. The click handler treats `undefined !== 'all'` as true and toggles the chip itself to `active`. Clicking "Clear Filters" highlights it as if it's an active filter. |
| Evidence | `public/app.js` lines 386-411; `clear-filters` chip at `public/index.html` line 682 |
| Proposed improvement | Exclude the `clear-filters` chip from the toggle logic. It should only reset `currentFilters`, clear dropdowns, deactivate all other chips, and re-render |
| Expected benefit | Clear Filters behaves as expected; no spurious active state |
| Complexity | Low |
| Dependencies | None |

---

## P1 — High-Value Improvements

### P1-1 — Replace fabricated filter attributes with real data

| Field | Value |
|-------|-------|
| Category | Code Quality / Data Integrity |
| Severity | High |
| Problem | `getEmploymentType`, `getDuration`, `getRoleCategory` derive filter values from title string matching (e.g., "analyst" → "3 months"). These attributes don't exist in `jobs.json`. The filtering UI presents invented data as if it were real. |
| Evidence | `public/app.js` lines 84-117; `jobs.json` has only `id`, `title`, `company`, `location`, `stipend` |
| Proposed improvement | Add `employmentType`, `duration`, `role`, and `workArrangement` fields to each record in `jobs.json`. Remove the four guessing functions from `public/app.js`. Use the real data for filtering and badges |
| Expected benefit | Filter values reflect reality, not title heuristics; easier to maintain and extend |
| Complexity | Medium |
| Dependencies | None |

### P1-2 — Add CORS headers to both backends

| Field | Value |
|-------|-------|
| Category | Security |
| Severity | High |
| Problem | Neither the Node.js server nor the Cloudflare Worker sets `Access-Control-Allow-Origin` or related CORS headers. If the frontend is ever served from a different origin than the API (e.g., a custom domain), browsers will block all API requests. |
| Evidence | `server.js` `sendJson()` line 12; Cloudflare `json()` function line 25 |
| Proposed improvement | Add `Access-Control-Allow-Origin: *` (or the specific frontend origin) to all JSON responses. Consider `Access-Control-Allow-Methods` and `Access-Control-Allow-Headers` for preflight |
| Expected benefit | API is callable from any frontend origin; deployment flexibility |
| Complexity | Low |
| Dependencies | None |

### P1-3 — Refresh filter dropdowns after every search

| Field | Value |
|-------|-------|
| Category | UX |
| Severity | High |
| Problem | `populateFilters` is guarded by `if (filterType.options.length <= 1)`, so dropdowns are populated only once — on the first `show()` call. After a search narrows the job set, the dropdowns still list values from the full dataset, including values that match zero results. |
| Evidence | `public/app.js` line 277 |
| Proposed improvement | Remove the guard and repopulate dropdowns on every `show()` call based on the current `allJobs` set. Alternatively, disable options that match zero results |
| Expected benefit | Filter options always reflect the currently visible job set |
| Complexity | Low |
| Dependencies | P1-1 (if using real data attributes) |

### P1-4 — Add loading state for initial job load

| Field | Value |
|-------|-------|
| Category | UX |
| Severity | High |
| Problem | `show()` renders nothing until `fetch('/api/jobs')` resolves. On slow networks the user sees a blank job list with no feedback. |
| Evidence | `public/app.js` lines 270-289 |
| Proposed improvement | Show a loading spinner/skeleton in `#jobs` before the fetch resolves; replace with results or error when complete |
| Expected benefit | User understands the page is working, not broken |
| Complexity | Low |
| Dependencies | None |

### P1-5 — Cloudflare Worker duplicates jobs data instead of sharing `jobs.json`

| Field | Value |
|-------|-------|
| Category | Architecture / Maintainability |
| Severity | High |
| Problem | `cloudflare/src/index.js` lines 13-22 hardcode the same 8 jobs that live in `jobs.json`. If `jobs.json` is updated (new job, changed stipend), the Worker's data goes stale. The two deployment targets can diverge silently. |
| Evidence | `cloudflare/src/index.js` lines 13-22 vs `jobs.json` |
| Proposed improvement | Either import the same job data into the Worker (if bundling allows) or document that the Worker's embedded `JOBS` array is a deliberate snapshot that must be manually synced with `jobs.json` |
| Expected benefit | Single source of truth for job data; no silent drift |
| Complexity | Medium |
| Dependencies | None |

### P1-6 — Add request body size limit

| Field | Value |
|-------|-------|
| Category | Security |
| Severity | High |
| Problem | `readBody()` reads the entire request body into memory with no size cap. A client can send an arbitrarily large body and exhaust server memory. |
| Evidence | `server.js` lines 25-37 |
| Proposed improvement | Enforce a maximum body size (e.g., 1 MB) in `readBody`; return 413 (Payload Too Large) if exceeded |
| Expected benefit | Protection against memory exhaustion via large payloads |
| Complexity | Low |
| Dependencies | None |

---

## P2 — Refinements

### P2-1 — Move job-card Save button into the title row

| Field | Value |
|-------|-------|
| Category | UI |
| Severity | Low |
| Problem | The Save button is in a separate `.job-card-actions` column at the bottom-right of the card, vertically disconnected from the job title and company it acts on. |
| Evidence | `public/app.js` line 241 (`renderJobsList`) |
| Proposed improvement | Move the Save button into `.job-title-row` (top-right, aligned with the job title) so it's visually grouped with the job it modifies |
| Expected benefit | Clearer visual relationship between job and action |
| Complexity | Low |
| Dependencies | None |

### P2-2 — Fix invalid HTML: badges inside `<p>` in saved items

| Field | Value |
|-------|-------|
| Category | UI / Accessibility |
| Severity | Low |
| Problem | `renderSavedList` places `<span>` badge elements inside a `<p class="saved-item-meta">`. `<p>` is phrasing content and cannot contain flow content like `<span>` groups with layout. Browsers tolerate it, but it's invalid HTML. |
| Evidence | `public/app.js` line 260 |
| Proposed improvement | Change `.saved-item-meta` from `<p>` to `<div>` |
| Expected benefit | Valid, semantic HTML |
| Complexity | Low |
| Dependencies | None |

### P2-3 — Show filtered job count in nav, not total

| Field | Value |
|-------|-------|
| Category | UI |
| Severity | Low |
| Problem | `nav-jobs-count` displays `allJobs.length` (8) even when filters reduce the visible set. |
| Evidence | `public/app.js` line 72 (`updateNavCounts`) |
| Proposed improvement | Display the count of jobs matching current filters, or relabel the badge as "Total jobs" |
| Expected benefit | Accurate information at a glance |
| Complexity | Low |
| Dependencies | None |

### P2-4 — Align `<h1>` with `<title>`

| Field | Value |
|-------|-------|
| Category | UI |
| Severity | Low |
| Problem | `<h1>` says "Job board" but `<title>` says "Job board — Saved Jobs". |
| Evidence | `public/index.html` line 6 vs line 10 |
| Proposed improvement | Make them consistent (e.g., both "Job board") |
| Expected benefit | Brand consistency |
| Complexity | Low |
| Dependencies | None |

### P2-5 — Add `aria-labelledby` to `filter-chips` group

| Field | Value |
|-------|-------|
| Category | Accessibility |
| Severity | Low |
| Problem | `<div class="filter-chips" role="group" aria-label="Quick filters">` — using `aria-label` is acceptable but `aria-labelledby` pointing to a visible heading is more robust for translation and screen readers. |
| Evidence | `public/index.html` line 676 |
| Proposed improvement | Add a visible `<legend>` or heading for the quick-filters group and reference it with `aria-labelledby` |
| Expected benefit | Better screen-reader experience |
| Complexity | Low |
| Dependencies | None |

### P2-6 — Simplify `renderBadge` nested map

| Field | Value |
|-------|-------|
| Category | Code Quality |
| Severity | Low |
| Problem | `renderBadge` uses a deeply nested object (`map[type][value]`) for a 3-category lookup. Overly complex for the task. |
| Evidence | `public/app.js` lines 246-249 |
| Proposed improvement | Replace with a flat lookup object or a small switch statement |
| Expected benefit | Easier to read and modify |
| Complexity | Low |
| Dependencies | None |

### P2-7 — Commit uncommitted working-tree changes

| Field | Value |
|-------|-------|
| Category | DevEx / Process |
| Severity | Low |
| Problem | `public/app.js` and `public/index.html` are modified but not committed. `git status` shows dirty tree. The deployed state does not match the committed state. |
| Evidence | `git status` output |
| Proposed improvement | Commit the changes with a neutral identity (as prior commits were made) |
| Expected benefit | Repo reflects the actual deployed code |
| Complexity | Low |
| Dependencies | None |

---

## P3 — Optional Future Features

### P3-1 — Add "Apply" link/button on job cards

| Field | Value |
|-------|-------|
| Category | Feature |
| Value | High |
| Problem | Job cards have no path to apply. A job board without application capability is a directory, not a job board. |
| Proposed improvement | Add an `applyUrl` field to `jobs.json` and render an "Apply" button linking to it |
| Complexity | Low |

### P3-2 — Add job detail view

| Field | Value |
|-------|-------|
| Category | Feature |
| Value | Medium |
| Problem | Clicking a job does nothing. All information is crammed into cards. |
| Proposed improvement | Clicking a job opens a detail panel or route with full description, requirements, application instructions |
| Complexity | Medium |

### P3-3 — Add stipend range filter

| Field | Value |
|-------|-------|
| Category | Feature |
| Value | High |
| Problem | The most important filter for job seekers (compensation) is missing. |
| Proposed improvement | Add `stipendMin`/`stipendMax` range filter (dropdown or slider) |
| Complexity | Medium |

### P3-4 — Add company filter / grouping

| Field | Value |
|-------|-------|
| Category | Feature |
| Value | Medium |
| Problem | Users can't browse all jobs from one company. |
| Proposed improvement | Add company dropdown filter or group jobs by company |
| Complexity | Low |

### P3-5 — Add "date posted" field and sort

| Field | Value |
|-------|-------|
| Category | Feature |
| Value | Low |
| Problem | Users can't tell if a listing is fresh or stale. |
| Proposed improvement | Add `postedAt` to `jobs.json`; add "Posted" sort option |
| Complexity | Low |

### P3-6 — Frontend unit tests for `public/app.js`

| Field | Value |
|-------|-------|
| Category | Testing |
| Value | Medium |
| Problem | `public/app.js` (search, filters, save/unsave, tab switching) has no test coverage. |
| Proposed improvement | Add `node:test`-based tests using `jsdom` or fetch mocking |
| Complexity | Medium |

### P3-7 — Cloudflare Worker tests

| Field | Value |
|-------|-------|
| Category | Testing |
| Value | Medium |
| Problem | `cloudflare/package.json` test script is a placeholder. Worker D1 queries and asset serving are untested. |
| Proposed improvement | Add `vitest` or `miniflare`-based tests for the Worker |
| Complexity | Medium |

### P3-8 — E2E browser tests

| Field | Value |
|-------|-------|
| Category | Testing |
| Value | High |
| Problem | No Playwright or browser tests exist. `dogfood-output/screenshots/` is empty. |
| Proposed improvement | Add Playwright tests for: job list render, save/unsave persistence across refresh, filters, mobile sidebar, empty states |
| Complexity | Medium |

### P3-9 — Optimistic save/unsave UI updates

| Field | Value |
|-------|-------|
| Category | Feature |
| Value | Low |
| Problem | Save/Unsave waits for the API response before updating the button state. Sluggish on high-latency connections. |
| Proposed improvement | Update `savedIds` and re-render immediately on click, revert on error |
| Complexity | Medium |

---

## What Should Not Be Changed

| Item | Reason |
|------|--------|
| Zero-dependency Node.js stack | Appropriate for this scale. Adding Express/Fastify is over-engineering. |
| Atomic write queue + corrupt-file protection in `lib/saved.js` | Production-quality; do not simplify or remove. |
| JSON file persistence for the Node app | Correct trade-off, documented in README. |
| Token-based CSS custom properties | Clean, themable, no magic numbers. Do not replace with a CSS framework. |
| Identical API contract on Node.js and Cloudflare Worker | Maintain this parity — it's a strength. |
| `saved.json` gitignore entry | Correct — runtime data should not be committed. |

---

## What Is Unnecessarily Complicated

| Item | Recommendation |
|------|---------------|
| `renderBadge` nested map (`public/app.js` lines 246-249) | Simplify to flat lookup |
| Quick-filter chips duplicating dropdown filters | Remove chips or make them true multi-select shortcuts |
| `enrichJob` fabricating attributes from titles | Move to real data in `jobs.json` (P1-1) |
| `cloudflare/migrations/0001_initial.sql` identical to `schema.sql` | Remove one; they are redundant |

---

## What Should Be Added

| Item | Priority |
|------|----------|
| `touch saved.json` documentation or volume fix (P0-1) | P0 |
| Quick-filter single-select or true multi-select (P0-2) | P0 |
| Clear Filters bug fix (P0-3) | P0 |
| Real filter attributes in `jobs.json` (P1-1) | P1 |
| CORS headers (P1-2) | P1 |
| Filter dropdown refresh after search (P1-3) | P1 |
| Loading state (P1-4) | P1 |
| Body size limit (P1-6) | P1 |
| Save button in title row (P2-1) | P2 |
| Invalid HTML fix (P2-2) | P2 |
| Commit working tree (P2-7) | P2 |

---

## Estimated Effort

- **P0 (3 items):** ~1-2 hours total. All are small, localized fixes in `public/app.js` and `docker-compose.yml`.
- **P1 (6 items):** ~4-6 hours. P1-1 (data migration) and P1-5 (Worker data sharing) are the larger items.
- **P2 (7 items):** ~2-3 hours. Mostly CSS/HTML cleanup and one git commit.
- **P3 (9 items):** Optional. Range from low to medium effort each; none are required for a credible release.

**Recommended sequence:** P0 → P2-7 (commit) → P1 → P2 → P3 (selective).
