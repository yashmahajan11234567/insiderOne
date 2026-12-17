// Cloudflare Worker for the Saved Jobs job board API.
//
// Implements the same REST API contract as the original Node.js server:
//   GET  /api/jobs          - list all jobs (with optional ?q= search)
//   GET  /api/saved         - list saved jobs (joined with D1)
//   POST  /api/saved        - save a job ({ "jobId": "..." })
//   DELETE /api/saved/:id   - remove a saved job
//
// Persistence: Cloudflare D1 (bound as SAVED_JOBS_DB).
// Jobs data is embedded here (same 8 fictitious records as jobs.json) since
// the Worker is a separate deployment target from the original Node app.

const JOBS = [
  { id: "j1", title: "Data Analyst Intern", company: "Brightlane Retail", location: "Remote", stipend: 12000 },
  { id: "j2", title: "Frontend Developer Intern", company: "Kite Learning", location: "Pune", stipend: 15000 },
  { id: "j3", title: "Content Writer Intern", company: "Tarang Media", location: "Remote", stipend: 8000 },
  { id: "j4", title: "Finance Intern", company: "Kosha Fintech", location: "Mumbai", stipend: 10000 },
  { id: "j5", title: "UI/UX Design Intern", company: "Pebble Health", location: "Bengaluru", stipend: 15000 },
  { id: "j6", title: "Backend Developer Intern", company: "Orbit Logistics", location: "Remote", stipend: 20000 },
  { id: "j7", title: "Marketing Intern", company: "Saffron Foods", location: "Delhi NCR", stipend: 8000 },
  { id: "j8", title: "Customer Support Intern", company: "Vayu Mobility", location: "Remote", stipend: 9000 },
];

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

function error(message, status) {
  return json({ error: message }, status);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const pathname = url.pathname;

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
      return json(results);
    }

    // ---- GET /api/saved ----
    if (request.method === "GET" && pathname === "/api/saved") {
      try {
        const { results } = await env.SAVED_JOBS_DB
          .prepare("SELECT job_id FROM saved_jobs ORDER BY created_at ASC")
          .run();
        const savedIds = new Set((results ?? []).map((r) => r.job_id));
        const savedJobs = JOBS.filter((j) => savedIds.has(j.id));
        return json(savedJobs);
      } catch (err) {
        return error("Failed to load saved jobs", 500);
      }
    }

    // ---- POST /api/saved ----
    if (request.method === "POST" && pathname === "/api/saved") {
      let body;
      try {
        body = await request.json();
      } catch (_err) {
        return error("Invalid JSON body", 400);
      }

      const jobId = body && typeof body === "object" ? body.jobId : undefined;
      if (typeof jobId !== "string" || jobId.trim().length === 0) {
        return error("jobId is required and must be a non-empty string", 400);
      }

      // Validate jobId exists in the jobs dataset.
      if (!JOBS.some((j) => j.id === jobId)) {
        return error(`Unknown job id: ${jobId}`, 400);
      }

      try {
        const existing = await env.SAVED_JOBS_DB
          .prepare("SELECT 1 FROM saved_jobs WHERE job_id = ?")
          .bind(jobId)
          .first();
        if (existing) {
          return json({ job: JOBS.find((j) => j.id === jobId), message: "already saved" }, 200);
        }

        await env.SAVED_JOBS_DB
          .prepare("INSERT INTO saved_jobs (job_id) VALUES (?)")
          .bind(jobId)
          .run();

        const job = JOBS.find((j) => j.id === jobId);
        return json({ job }, 201);
      } catch (err) {
        return error("Failed to save job", 500);
      }
    }

    // ---- DELETE /api/saved/:jobId ----
    if (request.method === "DELETE" && pathname.startsWith("/api/saved/")) {
      const jobId = pathname.slice("/api/saved/".length);
      if (typeof jobId !== "string" || jobId.trim().length === 0) {
        return error("jobId is required", 400);
      }

      // Validate jobId exists in the jobs dataset.
      if (!JOBS.some((j) => j.id === jobId)) {
        return error(`Unknown job id: ${jobId}`, 400);
      }

      try {
        const existing = await env.SAVED_JOBS_DB
          .prepare("SELECT 1 FROM saved_jobs WHERE job_id = ?")
          .bind(jobId)
          .first();
        if (!existing) {
          return error("Job is not saved", 404);
        }

        await env.SAVED_JOBS_DB
          .prepare("DELETE FROM saved_jobs WHERE job_id = ?")
          .bind(jobId)
          .run();

        const job = JOBS.find((j) => j.id === jobId);
        return json({ job }, 200);
      } catch (err) {
        return error("Failed to remove job", 500);
      }
    }

    // ---- Debug: list env bindings ---
    if (request.method === "GET" && pathname === "/__env") {
      const keys = [];
      for (const key of Object.keys(env)) {
        keys.push(key);
      }
      let assetsList = null;
      try {
        const list = await env.__STATIC_CONTENT.list();
        assetsList = list.keys.map(k => k.name);
      } catch (_e) {
        assetsList = `list error: ${_e.message}`;
      }
      return json({ envKeys: keys, hasAssets: !!env.__STATIC_CONTENT, assetsList });
    }

    // Serve static assets from the [site] bucket for non-API routes.
    // __STATIC_CONTENT is a KV namespace binding created by [site] in wrangler.toml.
    const assetPath = pathname === "/" ? "index.html" : pathname.slice(1);
    try {
      // Try direct key match first
      let value = await env.__STATIC_CONTENT.get(assetPath);
      if (value === null) {
        // Try with "public/" prefix (files may be stored under bucket path)
        value = await env.__STATIC_CONTENT.get("public/" + assetPath);
      }
      if (value === null) {
        return error("Not found", 404);
      }
      // Determine content type based on file extension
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
      return error("Not found", 404);
    }
  },
};
