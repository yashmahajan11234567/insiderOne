import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import {
  loadSaved,
  saveJob,
  removeJob,
} from "../lib/saved.js";
import { createApp } from "../server.js";
import { mkdtemp, rm, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

// Each test gets its own temp directory. Real application data is never touched.
let storageUrl;
let tempDir;

beforeEach(async () => {
  tempDir = await mkdtemp(join(tmpdir(), "job-board-test-"));
  storageUrl = pathToFileURL(join(tempDir, "saved.json"));
});

afterEach(async () => {
  await rm(tempDir, { recursive: true, force: true });
});

test("loadSaved returns empty list and corrupt:false when file is missing", async () => {
  const result = await loadSaved(storageUrl);
  assert.deepEqual(result, { ids: [], corrupt: false });
});

test("loadSaved returns ids from a valid saved.json", async () => {
  await writeFile(storageUrl, JSON.stringify(["j1", "j2"]), "utf8");
  const result = await loadSaved(storageUrl);
  assert.deepEqual(result, { ids: ["j1", "j2"], corrupt: false });
});

test("loadSaved filters out non-string and empty entries", async () => {
  await writeFile(storageUrl, JSON.stringify(["j1", "", 123, null, "j2"]), "utf8");
  const result = await loadSaved(storageUrl);
  assert.deepEqual(result.ids, ["j1", "j2"]);
  assert.equal(result.corrupt, false);
});

test("loadSaved logs corruption and returns empty list without overwriting", async () => {
  await writeFile(storageUrl, "{ not valid json", "utf8");
  const result = await loadSaved(storageUrl);
  assert.deepEqual(result, { ids: [], corrupt: true });
  // File must be left untouched (still corrupt)
  const raw = await readFile(storageUrl, "utf8");
  assert.equal(raw, "{ not valid json");
});

test("loadSaved treats non-array JSON as corrupt and leaves file untouched", async () => {
  await writeFile(storageUrl, JSON.stringify({ not: "an array" }), "utf8");
  const result = await loadSaved(storageUrl);
  assert.deepEqual(result, { ids: [], corrupt: true });
  const raw = await readFile(storageUrl, "utf8");
  assert.equal(raw, JSON.stringify({ not: "an array" }));
});

test("saveJob adds a job id and returns alreadySaved:false", async () => {
  const result = await saveJob(storageUrl, "j1");
  assert.equal(result.alreadySaved, false);
  const stored = await loadSaved(storageUrl);
  assert.deepEqual(stored.ids, ["j1"]);
});

test("saveJob is idempotent: saving twice keeps one copy", async () => {
  const first = await saveJob(storageUrl, "j1");
  const second = await saveJob(storageUrl, "j1");
  assert.equal(first.alreadySaved, false);
  assert.equal(second.alreadySaved, true);
  const stored = await loadSaved(storageUrl);
  assert.deepEqual(stored.ids, ["j1"]);
});

test("saveJob persists across a fresh load (simulated server restart)", async () => {
  await saveJob(storageUrl, "j3");
  // New loadSaved call against the same file = simulated restart
  const stored = await loadSaved(storageUrl);
  assert.deepEqual(stored.ids, ["j3"]);
});

test("saveJob throws on empty string jobId", async () => {
  await assert.rejects(() => saveJob(storageUrl, ""), /non-empty string/);
});

test("saveJob throws on non-string jobId", async () => {
  await assert.rejects(() => saveJob(storageUrl, 123), /non-empty string/);
});

test("saveJob refuses to overwrite a corrupted storage file", async () => {
  await writeFile(storageUrl, "{ corrupt", "utf8");
  await assert.rejects(() => saveJob(storageUrl, "j1"), /corrupted/);
  // File must remain untouched
  const raw = await readFile(storageUrl, "utf8");
  assert.equal(raw, "{ corrupt");
});

test("removeJob removes a saved job and returns removed:true", async () => {
  await saveJob(storageUrl, "j1");
  await saveJob(storageUrl, "j2");
  const result = await removeJob(storageUrl, "j1");
  assert.equal(result.removed, true);
  const stored = await loadSaved(storageUrl);
  assert.deepEqual(stored.ids, ["j2"]);
});

test("removeJob returns removed:false when job is not saved", async () => {
  await saveJob(storageUrl, "j1");
  const result = await removeJob(storageUrl, "j9");
  assert.equal(result.removed, false);
  const stored = await loadSaved(storageUrl);
  assert.deepEqual(stored.ids, ["j1"]);
});

test("removeJob refuses to overwrite a corrupted storage file", async () => {
  await writeFile(storageUrl, "{ corrupt", "utf8");
  await assert.rejects(() => removeJob(storageUrl, "j1"), /corrupted/);
  const raw = await readFile(storageUrl, "utf8");
  assert.equal(raw, "{ corrupt");
});

test("concurrent saves do not lose updates", async () => {
  // Fire 10 concurrent saves of distinct job ids
  const promises = ["j1", "j2", "j3", "j4", "j5", "j6", "j7", "j8", "j9", "j10"].map(
    (id) => saveJob(storageUrl, id)
  );
  const results = await Promise.all(promises);
  assert.equal(results.filter((r) => r.alreadySaved === false).length, 10);
  const stored = await loadSaved(storageUrl);
  assert.equal(stored.ids.length, 10);
  for (const id of ["j1", "j2", "j3", "j4", "j5", "j6", "j7", "j8", "j9", "j10"]) {
    assert.ok(stored.ids.includes(id));
  }
});

test("concurrent save and remove do not lose updates", async () => {
  await saveJob(storageUrl, "j1");
  await saveJob(storageUrl, "j2");
  const results = await Promise.all([
    saveJob(storageUrl, "j3"),
    removeJob(storageUrl, "j1"),
    saveJob(storageUrl, "j4"),
    removeJob(storageUrl, "j2"),
  ]);
  // Exactly one of the two removes should have found its job (both were saved)
  const removedCount = results.filter((r) => r.removed === true).length;
  assert.equal(removedCount, 2);
  const stored = await loadSaved(storageUrl);
  assert.deepEqual(stored.ids.sort(), ["j3", "j4"]);
});

test("removeJob throws on empty string jobId", async () => {
  await assert.rejects(() => removeJob(storageUrl, ""), /non-empty string/);
});

// ---- HTTP integration tests ----

function startTestServer(storageUrl) {
  const server = createApp(storageUrl).listen(0);
  return new Promise((resolve, reject) => {
    server.once("listening", () => {
      const port = server.address().port;
      resolve({ server, base: `http://localhost:${port}` });
    });
    server.once("error", reject);
  });
}

async function stopServer(server) {
  return new Promise((resolve) => server.close(resolve));
}

async function apiRequest(base, path, options = {}) {
  const res = await fetch(`${base}${path}`, options);
  let body;
  const contentType = res.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    body = await res.json();
  } else {
    body = await res.text();
  }
  return { status: res.status, body, headers: res.headers };
}

test("GET /api/saved returns empty array when nothing saved", async () => {
  const dir = await mkdtemp(join(tmpdir(), "job-board-integration-"));
  const storageUrl = pathToFileURL(join(dir, "saved.json"));
  try {
    const { server, base } = await startTestServer(storageUrl);
    try {
      const res = await apiRequest(base, "/api/saved");
      assert.equal(res.status, 200);
      assert.deepEqual(res.body, []);
    } finally {
      await stopServer(server);
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("POST /api/saved saves a job and returns 201", async () => {
  const dir = await mkdtemp(join(tmpdir(), "job-board-integration-"));
  const storageUrl = pathToFileURL(join(dir, "saved.json"));
  try {
    const { server, base } = await startTestServer(storageUrl);
    try {
      const res = await apiRequest(base, "/api/saved", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobId: "j1" }),
      });
      assert.equal(res.status, 201);
      assert.equal(res.body.job.id, "j1");
      assert.equal(res.body.job.title, "Data Analyst Intern");

      // GET now returns the saved job
      const getRes = await apiRequest(base, "/api/saved");
      assert.equal(getRes.status, 200);
      assert.deepEqual(getRes.body.map((j) => j.id), ["j1"]);
    } finally {
      await stopServer(server);
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("POST /api/saved duplicate save returns 200 and keeps one copy", async () => {
  const dir = await mkdtemp(join(tmpdir(), "job-board-integration-"));
  const storageUrl = pathToFileURL(join(dir, "saved.json"));
  try {
    const { server, base } = await startTestServer(storageUrl);
    try {
      const first = await apiRequest(base, "/api/saved", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobId: "j2" }),
      });
      assert.equal(first.status, 201);

      const second = await apiRequest(base, "/api/saved", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobId: "j2" }),
      });
      assert.equal(second.status, 200);
      assert.equal(second.body.message, "already saved");

      const getRes = await apiRequest(base, "/api/saved");
      assert.deepEqual(getRes.body.map((j) => j.id), ["j2"]);
    } finally {
      await stopServer(server);
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("POST /api/saved rejects unknown job id with 400", async () => {
  const dir = await mkdtemp(join(tmpdir(), "job-board-integration-"));
  const storageUrl = pathToFileURL(join(dir, "saved.json"));
  try {
    const { server, base } = await startTestServer(storageUrl);
    try {
      const res = await apiRequest(base, "/api/saved", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobId: "nonexistent" }),
      });
      assert.equal(res.status, 400);
      assert.ok(res.body.error.includes("Unknown job id"));

      // Nothing was saved
      const getRes = await apiRequest(base, "/api/saved");
      assert.deepEqual(getRes.body, []);
    } finally {
      await stopServer(server);
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("POST /api/saved rejects missing, empty, and non-string jobIds with 400", async () => {
  const dir = await mkdtemp(join(tmpdir(), "job-board-integration-"));
  const storageUrl = pathToFileURL(join(dir, "saved.json"));
  try {
    const { server, base } = await startTestServer(storageUrl);
    try {
      const cases = [
        { body: {}, label: "missing jobId" },
        { body: { jobId: "" }, label: "empty jobId" },
        { body: { jobId: 123 }, label: "non-string jobId" },
        { body: { jobId: null }, label: "null jobId" },
      ];
      for (const c of cases) {
        const res = await apiRequest(base, "/api/saved", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(c.body),
        });
        assert.equal(res.status, 400, `failed for ${c.label}`);
        assert.ok(res.body.error);
      }
    } finally {
      await stopServer(server);
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("POST /api/saved rejects malformed JSON body with 400 and does not crash", async () => {
  const dir = await mkdtemp(join(tmpdir(), "job-board-integration-"));
  const storageUrl = pathToFileURL(join(dir, "saved.json"));
  try {
    const { server, base } = await startTestServer(storageUrl);
    try {
      // Send malformed JSON directly
      const res = await fetch(`${base}/api/saved`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "not json {",
      });
      assert.equal(res.status, 400);
      const body = await res.json();
      assert.ok(body.error.includes("Invalid JSON"));

      // Server still works after the malformed request
      const good = await apiRequest(base, "/api/saved", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobId: "j3" }),
      });
      assert.equal(good.status, 201);
    } finally {
      await stopServer(server);
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("DELETE /api/saved/:jobId removes a saved job and returns 200", async () => {
  const dir = await mkdtemp(join(tmpdir(), "job-board-integration-"));
  const storageUrl = pathToFileURL(join(dir, "saved.json"));
  try {
    const { server, base } = await startTestServer(storageUrl);
    try {
      await apiRequest(base, "/api/saved", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobId: "j4" }),
      });

      const delRes = await apiRequest(base, "/api/saved/j4", {
        method: "DELETE",
      });
      assert.equal(delRes.status, 200);
      assert.equal(delRes.body.job.id, "j4");

      const getRes = await apiRequest(base, "/api/saved");
      assert.deepEqual(getRes.body, []);
    } finally {
      await stopServer(server);
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("DELETE /api/saved/:jobId returns 404 when job is not saved", async () => {
  const dir = await mkdtemp(join(tmpdir(), "job-board-integration-"));
  const storageUrl = pathToFileURL(join(dir, "saved.json"));
  try {
    const { server, base } = await startTestServer(storageUrl);
    try {
      const res = await apiRequest(base, "/api/saved/j5", { method: "DELETE" });
      assert.equal(res.status, 404);
      assert.ok(res.body.error);
    } finally {
      await stopServer(server);
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("DELETE /api/saved/:jobId rejects unknown job id with 400", async () => {
  const dir = await mkdtemp(join(tmpdir(), "job-board-integration-"));
  const storageUrl = pathToFileURL(join(dir, "saved.json"));
  try {
    const { server, base } = await startTestServer(storageUrl);
    try {
      const res = await apiRequest(base, "/api/saved/zzz", { method: "DELETE" });
      assert.equal(res.status, 400);
      assert.ok(res.body.error.includes("Unknown job id"));
    } finally {
      await stopServer(server);
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("saved jobs persist across a genuine server restart", async () => {
  const dir = await mkdtemp(join(tmpdir(), "job-board-restart-"));
  const storageUrl = pathToFileURL(join(dir, "saved.json"));

  // First server instance: save a job
  {
    const { server, base } = await startTestServer(storageUrl);
    try {
      const res = await apiRequest(base, "/api/saved", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobId: "j6" }),
      });
      assert.equal(res.status, 201);
    } finally {
      await stopServer(server);
    }
  }

  // Second server instance: same storage file, job should still be there
  {
    const { server, base } = await startTestServer(storageUrl);
    try {
      const res = await apiRequest(base, "/api/saved");
      assert.equal(res.status, 200);
      assert.deepEqual(res.body.map((j) => j.id), ["j6"]);
      assert.equal(res.body[0].title, "Backend Developer Intern");
    } finally {
      await stopServer(server);
    }
  }

  await rm(dir, { recursive: true, force: true });
});

test("loadSaved treats an empty storage file as empty list (not corrupt)", async () => {
  const dir = await mkdtemp(join(tmpdir(), "job-board-empty-"));
  const storageUrl = pathToFileURL(join(dir, "saved.json"));
  // Simulate a freshly created named volume: empty file exists.
  await writeFile(storageUrl, "", "utf8");
  try {
    const result = await loadSaved(storageUrl);
    assert.deepEqual(result, { ids: [], corrupt: false });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("loadSaved treats a whitespace-only storage file as empty list (not corrupt)", async () => {
  const dir = await mkdtemp(join(tmpdir(), "job-board-ws-"));
  const storageUrl = pathToFileURL(join(dir, "saved.json"));
  await writeFile(storageUrl, "   \n  \n", "utf8");
  try {
    const result = await loadSaved(storageUrl);
    assert.deepEqual(result, { ids: [], corrupt: false });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("saveJob succeeds on an empty storage file (first save on fresh volume)", async () => {
  const dir = await mkdtemp(join(tmpdir(), "job-board-first-"));
  const storageUrl = pathToFileURL(join(dir, "saved.json"));
  await writeFile(storageUrl, "", "utf8");
  try {
    const result = await saveJob(storageUrl, "j1");
    assert.equal(result.alreadySaved, false);
    const stored = await loadSaved(storageUrl);
    assert.deepEqual(stored.ids, ["j1"]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

// ---- HTTP integration: body size limits ----

test("POST /api/saved rejects oversized request body with 413", async () => {
  const dir = await mkdtemp(join(tmpdir(), "job-board-oversized-"));
  const storageUrl = pathToFileURL(join(dir, "saved.json"));
  try {
    const { server, base } = await startTestServer(storageUrl);
    try {
      // Body larger than MAX_BODY_SIZE (1 MB).
      const oversized = "x".repeat(1024 * 1024 + 1);
      const res = await fetch(`${base}/api/saved`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobId: oversized }),
      });
      assert.equal(res.status, 413);
      const body = await res.json();
      assert.ok(body.error);
    } finally {
      await stopServer(server);
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

// ---- HTTP integration: CORS preflight ----

test("OPTIONS preflight returns 204", async () => {
  const dir = await mkdtemp(join(tmpdir(), "job-board-cors-"));
  const storageUrl = pathToFileURL(join(dir, "saved.json"));
  try {
    const { server, base } = await startTestServer(storageUrl);
    try {
      const res = await fetch(`${base}/api/saved`, {
        method: "OPTIONS",
        headers: {
          Origin: "http://localhost:3000",
          "Access-Control-Request-Method": "POST",
          "Access-Control-Request-Headers": "content-type",
        },
      });
      // ALLOWED_CORS_ORIGINS is empty by default, so no CORS headers are set,
      // but the preflight still returns 204.
      assert.equal(res.status, 204);
    } finally {
      await stopServer(server);
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("GET /api/saved on corrupt storage file returns empty list and does not crash", async () => {
  const dir = await mkdtemp(join(tmpdir(), "job-board-corrupt-"));
  const storageUrl = pathToFileURL(join(dir, "saved.json"));
  await writeFile(storageUrl, "{ corrupt", "utf8");
  try {
    const { server, base } = await startTestServer(storageUrl);
    try {
      const res = await apiRequest(base, "/api/saved");
      assert.equal(res.status, 200);
      assert.deepEqual(res.body, []);
    } finally {
      await stopServer(server);
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
