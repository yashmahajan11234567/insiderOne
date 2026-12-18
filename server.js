// A small job board: a JSON API and one page. Run with `npm start`.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { loadJobs, searchJobs } from "./lib/jobs.js";
import { loadSaved, saveJob, removeJob, DEFAULT_STORAGE_URL } from "./lib/saved.js";

const PORT = Number(process.env.PORT ?? 3000);

// Maximum request body size in bytes (1 MB). Prevents memory exhaustion
// from oversized payloads.
const MAX_BODY_SIZE = 1024 * 1024;

// Allowed CORS origins. Empty by default (restrictive): no cross-origin
// access is granted unless an origin is explicitly added. Add frontend
// origins here when the API is served from a different origin than the UI.
const ALLOWED_CORS_ORIGINS = new Set([]);

function sendJson(res, status, body, origin) {
  const headers = { "content-type": "application/json; charset=utf-8" };
  if (origin && ALLOWED_CORS_ORIGINS.has(origin)) {
    headers["access-control-allow-origin"] = origin;
    headers["access-control-allow-methods"] = "GET, POST, DELETE, OPTIONS";
    headers["access-control-allow-headers"] = "content-type";
  }
  res.writeHead(status, headers);
  res.end(JSON.stringify(body));
}

class BodyError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

// Reads and parses a JSON request body. Returns null for an empty body.
// Throws BodyError(400) for malformed JSON and BodyError(413) for bodies
// exceeding MAX_BODY_SIZE so the server never crashes on a bad payload.
async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_SIZE) {
      throw new BodyError("Request body too large", 413);
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  if (!raw || !raw.trim()) return null;
  try {
    return JSON.parse(raw);
  } catch (_err) {
    throw new BodyError("Invalid JSON body", 400);
  }
}

export function createApp(storageUrl = DEFAULT_STORAGE_URL) {
  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://localhost");
      const origin = req.headers.origin;

      // CORS preflight.
      if (req.method === "OPTIONS") {
        const headers = {};
        if (origin && ALLOWED_CORS_ORIGINS.has(origin)) {
          headers["access-control-allow-origin"] = origin;
          headers["access-control-allow-methods"] = "GET, POST, DELETE, OPTIONS";
          headers["access-control-allow-headers"] = "content-type";
        }
        res.writeHead(204, headers);
        return res.end();
      }

      if (req.method === "GET" && url.pathname === "/api/jobs") {
        const jobs = await loadJobs();
        return sendJson(res, 200, searchJobs(jobs, url.searchParams.get("q")), origin);
      }

      // ---- Saved jobs API ----

      if (req.method === "GET" && url.pathname === "/api/saved") {
        const { ids, corrupt } = await loadSaved(storageUrl);
        if (corrupt) {
          console.error(
            `[server] ${storageUrl} is corrupt; returning empty saved list`
          );
        }
        const jobs = await loadJobs();
        const savedJobs = jobs.filter((j) => ids.includes(j.id));
        return sendJson(res, 200, savedJobs, origin);
      }

      if (req.method === "POST" && url.pathname === "/api/saved") {
        let body;
        try {
          body = await readBody(req);
        } catch (err) {
          const status = err.status ?? 400;
          return sendJson(res, status, { error: err.message }, origin);
        }
        const jobId =
          body && typeof body === "object" ? body.jobId : undefined;
        if (typeof jobId !== "string" || jobId.trim().length === 0) {
          return sendJson(res, 400, {
            error: "jobId is required and must be a non-empty string",
          }, origin);
        }
        const jobs = await loadJobs();
        if (!jobs.some((j) => j.id === jobId)) {
          return sendJson(res, 400, { error: `Unknown job id: ${jobId}` }, origin);
        }
        try {
          const result = await saveJob(storageUrl, jobId);
          const job = jobs.find((j) => j.id === jobId);
          if (result.alreadySaved) {
            return sendJson(res, 200, { job, message: "already saved" }, origin);
          }
          return sendJson(res, 201, { job }, origin);
        } catch (err) {
          console.error(err);
          return sendJson(res, 500, { error: "Failed to save job" }, origin);
        }
      }

      if (req.method === "DELETE" && url.pathname.startsWith("/api/saved/")) {
        const jobId = url.pathname.slice("/api/saved/".length);
        if (typeof jobId !== "string" || jobId.trim().length === 0) {
          return sendJson(res, 400, { error: "jobId is required" }, origin);
        }
        const jobs = await loadJobs();
        if (!jobs.some((j) => j.id === jobId)) {
          return sendJson(res, 400, { error: `Unknown job id: ${jobId}` }, origin);
        }
        try {
          const result = await removeJob(storageUrl, jobId);
          if (!result.removed) {
            return sendJson(res, 404, { error: "Job is not saved" }, origin);
          }
          const job = jobs.find((j) => j.id === jobId);
          return sendJson(res, 200, { job }, origin);
        } catch (err) {
          console.error(err);
          return sendJson(res, 500, { error: "Failed to remove job" }, origin);
        }
      }

      if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/app.js")) {
        const file = url.pathname === "/" ? "index.html" : "app.js";
        const type = file.endsWith(".html") ? "text/html" : "text/javascript";
        const body = await readFile(new URL(`./public/${file}`, import.meta.url));
        res.writeHead(200, { "content-type": `${type}; charset=utf-8` });
        return res.end(body);
      }
      sendJson(res, 404, { error: "Not found" }, origin);
    } catch (err) {
      console.error(err);
      sendJson(res, 500, { error: "Something went wrong" }, origin);
    }
  });
}

// Started directly (npm start), not imported by a test.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  createApp().listen(PORT, () => console.log(`Job board on http://localhost:${PORT}`));
}
