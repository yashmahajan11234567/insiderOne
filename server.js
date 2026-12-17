// A small job board: a JSON API and one page. Run with `npm start`.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { loadJobs, searchJobs } from "./lib/jobs.js";
import { loadSaved, saveJob, removeJob, DEFAULT_STORAGE_URL } from "./lib/saved.js";

const PORT = Number(process.env.PORT ?? 3000);

function sendJson(res, status, body) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

class BodyError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

// Reads and parses a JSON request body. Returns null for an empty body.
// Throws BodyError(400) for malformed JSON so the server never crashes on
// a bad payload.
async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) {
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
      if (req.method === "GET" && url.pathname === "/api/jobs") {
        const jobs = await loadJobs();
        return sendJson(res, 200, searchJobs(jobs, url.searchParams.get("q")));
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
        return sendJson(res, 200, savedJobs);
      }

      if (req.method === "POST" && url.pathname === "/api/saved") {
        let body;
        try {
          body = await readBody(req);
        } catch (err) {
          const status = err.status ?? 400;
          return sendJson(res, status, { error: err.message });
        }
        const jobId =
          body && typeof body === "object" ? body.jobId : undefined;
        if (typeof jobId !== "string" || jobId.trim().length === 0) {
          return sendJson(res, 400, {
            error: "jobId is required and must be a non-empty string",
          });
        }
        const jobs = await loadJobs();
        if (!jobs.some((j) => j.id === jobId)) {
          return sendJson(res, 400, { error: `Unknown job id: ${jobId}` });
        }
        try {
          const result = await saveJob(storageUrl, jobId);
          const job = jobs.find((j) => j.id === jobId);
          if (result.alreadySaved) {
            return sendJson(res, 200, { job, message: "already saved" });
          }
          return sendJson(res, 201, { job });
        } catch (err) {
          console.error(err);
          return sendJson(res, 500, { error: "Failed to save job" });
        }
      }

      if (req.method === "DELETE" && url.pathname.startsWith("/api/saved/")) {
        const jobId = url.pathname.slice("/api/saved/".length);
        if (typeof jobId !== "string" || jobId.trim().length === 0) {
          return sendJson(res, 400, { error: "jobId is required" });
        }
        const jobs = await loadJobs();
        if (!jobs.some((j) => j.id === jobId)) {
          return sendJson(res, 400, { error: `Unknown job id: ${jobId}` });
        }
        try {
          const result = await removeJob(storageUrl, jobId);
          if (!result.removed) {
            return sendJson(res, 404, { error: "Job is not saved" });
          }
          const job = jobs.find((j) => j.id === jobId);
          return sendJson(res, 200, { job });
        } catch (err) {
          console.error(err);
          return sendJson(res, 500, { error: "Failed to remove job" });
        }
      }

      if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/app.js")) {
        const file = url.pathname === "/" ? "index.html" : "app.js";
        const type = file.endsWith(".html") ? "text/html" : "text/javascript";
        const body = await readFile(new URL(`./public/${file}`, import.meta.url));
        res.writeHead(200, { "content-type": `${type}; charset=utf-8` });
        return res.end(body);
      }
      sendJson(res, 404, { error: "Not found" });
    } catch (err) {
      console.error(err);
      sendJson(res, 500, { error: "Something went wrong" });
    }
  });
}

// Started directly (npm start), not imported by a test.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  createApp().listen(PORT, () => console.log(`Job board on http://localhost:${PORT}`));
}
