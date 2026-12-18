// Cloudflare Worker for the Saved Jobs job board API.
//
// Implements the same REST API contract as the original Node.js server:
//   GET  /api/jobs          - list all jobs (with optional ?q= search)
//   GET  /api/saved         - list saved jobs (joined with D1)
//   POST  /api/saved        - save a job ({ "jobId": "..." })
//   DELETE /api/saved/:id   - remove a saved job
//
// Persistence: Cloudflare D1 (bound as SAVED_JOBS_DB).
// Job data is imported from the shared jobs.json at the repository root so
// the Node.js app and the Worker always expose identical job records.
import JOBS from '../../jobs.json';

// Maximum request body size in bytes (1 MB). Prevents memory exhaustion
// from oversized payloads.
const MAX_BODY_SIZE = 1024 * 1024;

// Allowed CORS origins. Empty by default (restrictive): no cross-origin
// access is granted unless an origin is explicitly added.
const ALLOWED_CORS_ORIGINS = new Set([]);

function json(body, status = 200, origin) {
  const headers = { "content-type": "application/json; charset=utf-8" };
  if (origin && ALLOWED_CORS_ORIGINS.has(origin)) {
    headers["access-control-allow-origin"] = origin;
    headers["access-control-allow-methods"] = "GET, POST, DELETE, OPTIONS";
    headers["access-control-allow-headers"] = "content-type";
  }
  return new Response(JSON.stringify(body), { status, headers });
}

function error(message, status, origin) {
  return json({ error: message }, status, origin);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const pathname = url.pathname;
    const origin = request.headers.get("origin");

    // CORS preflight.
    if (request.method === "OPTIONS") {
      const headers = {};
      if (origin && ALLOWED_CORS_ORIGINS.has(origin)) {
        headers["access-control-allow-origin"] = origin;
        headers["access-control-allow-methods"] = "GET, POST, DELETE, OPTIONS";
        headers["access-control-allow-headers"] = "content-type";
      }
      return new Response(null, { status: 204, headers });
    }

    // ---- GET /api/jobs ----
    if (request.method === "GET" && pathname === "/api/jobs") {
      const q = url.searchParams.get("q") ?? "";
      const query = q.trim().toLowerCase();
      let results = JOBS;
      if (query) {
        results = JOBS.filter(
          (j) =>
            j.title.toLowerCase().includes(query) ||
            j.company.toLowerCase().includes(query) ||
            j.location.toLowerCase().includes(query)
        );
      }
      return json(results, 200, origin);
    }

    // ---- GET /api/saved ----
    if (request.method === "GET" && pathname === "/api/saved") {
      try {
        const { results } = await env.SAVED_JOBS_DB
          .prepare("SELECT job_id FROM saved_jobs ORDER BY created_at ASC")
          .run();
        const savedIds = new Set((results ?? []).map((r) => r.job_id));
        const savedJobs = JOBS.filter((j) => savedIds.has(j.id));
        return json(savedJobs, 200, origin);
      } catch (err) {
        return error("Failed to load saved jobs", 500, origin);
      }
    }

    // ---- POST /api/saved ----
    if (request.method === "POST" && pathname === "/api/saved") {
      // Reject oversized bodies before parsing.
      const contentLength = request.headers.get("content-length");
      if (contentLength && Number(contentLength) > MAX_BODY_SIZE) {
        return error("Request body too large", 413, origin);
      }
      let body;
      try {
        body = await request.json();
      } catch (_err) {
        return error("Invalid JSON body", 400, origin);
      }

      const jobId = body && typeof body === "object" ? body.jobId : undefined;
      if (typeof jobId !== "string" || jobId.trim().length === 0) {
        return error("jobId is required and must be a non-empty string", 400, origin);
      }

      // Validate jobId exists in the jobs dataset.
      if (!JOBS.some((j) => j.id === jobId)) {
        return error(`Unknown job id: ${jobId}`, 400, origin);
      }

      try {
        const existing = await env.SAVED_JOBS_DB
          .prepare("SELECT 1 FROM saved_jobs WHERE job_id = ?")
          .bind(jobId)
          .first();
        if (existing) {
          return json({ job: JOBS.find((j) => j.id === jobId), message: "already saved" }, 200, origin);
        }

        await env.SAVED_JOBS_DB
          .prepare("INSERT INTO saved_jobs (job_id) VALUES (?)")
          .bind(jobId)
          .run();

        const job = JOBS.find((j) => j.id === jobId);
        return json({ job }, 201, origin);
      } catch (err) {
        return error("Failed to save job", 500, origin);
      }
    }

    // ---- DELETE /api/saved/:jobId ----
    if (request.method === "DELETE" && pathname.startsWith("/api/saved/")) {
      const jobId = pathname.slice("/api/saved/".length);
      if (typeof jobId !== "string" || jobId.trim().length === 0) {
        return error("jobId is required", 400, origin);
      }

      // Validate jobId exists in the jobs dataset.
      if (!JOBS.some((j) => j.id === jobId)) {
        return error(`Unknown job id: ${jobId}`, 400, origin);
      }

      try {
        const existing = await env.SAVED_JOBS_DB
          .prepare("SELECT 1 FROM saved_jobs WHERE job_id = ?")
          .bind(jobId)
          .first();
        if (!existing) {
          return error("Job is not saved", 404, origin);
        }

        await env.SAVED_JOBS_DB
          .prepare("DELETE FROM saved_jobs WHERE job_id = ?")
          .bind(jobId)
          .run();

        const job = JOBS.find((j) => j.id === jobId);
        return json({ job }, 200, origin);
      } catch (err) {
        return error("Failed to remove job", 500, origin);
      }
    }

    // Serve static assets from the [site] bucket for non-API routes.
    // __STATIC_CONTENT is a KV namespace binding created by [site] in wrangler.toml.
    // Assets are stored under hashed names (e.g. index.21ba5d7803.html) but the
    // HTML references them by original name (/app.js), so we list keys and build
    // a name→key mapping at request time.
    const assetPath = pathname === "/" ? "index.html" : pathname.slice(1);
    try {
      const list = await env.__STATIC_CONTENT.list();
      const nameToKey = new Map();
      for (const key of list.keys) {
        // Strip wrangler's hash token: index.21ba5d7803.html → index.html
        const original = key.name.replace(/\.[0-9a-f]+\.(html|js|css)$/, ".$1");
        nameToKey.set(original, key.name);
      }
      const hashedKey = nameToKey.get(assetPath);
      if (!hashedKey) {
        return error("Not found", 404, origin);
      }
      const value = await env.__STATIC_CONTENT.get(hashedKey);
      if (value === null) {
        return error("Not found", 404, origin);
      }
      const ext = assetPath.split(".").pop();
      const contentType =
        ext === "html"
          ? "text/html"
          : ext === "js"
            ? "application/javascript"
            : ext === "css"
              ? "text/css"
              : "text/plain";
      return new Response(value, { headers: { "content-type": contentType } });
    } catch (_err) {
      return error("Not found", 404, origin);
    }
  },
};
