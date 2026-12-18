// Persistence layer for saved jobs.
//
// Server-independent: every function accepts an explicit storage URL so tests
// can point at temp files and never touch real application data.
//
// All saved jobs are stored as a single JSON array of jobId strings. Job IDs
// never become filenames, so there is no path-traversal risk.
//
// Writes are atomic: content is written to a .tmp file next to the storage
// file, then renamed over it. A promise-based write queue serializes concurrent
// save/remove requests so no update is lost. If an operation fails, the queue
// recovers on the next enqueue so subsequent requests keep processing.

import { readFile, writeFile } from "node:fs/promises";
import { rename } from "node:fs/promises";

export const DEFAULT_STORAGE_URL = new URL("../saved.json", import.meta.url);

// Serializes write operations. A failed operation rejects the queue, but the
// next enqueue call swallows that rejection via .catch and continues, so the
// queue self-heals and keeps processing subsequent requests.
let writeQueue = Promise.resolve();

function enqueue(operation) {
  writeQueue = writeQueue.catch(() => undefined).then(operation);
  return writeQueue;
}

function tmpUrlFor(storageUrl) {
  return new URL("./saved.json.tmp", storageUrl);
}

// Reads the saved-jobs file. Never throws:
//   - missing file        -> empty list, corrupt: false
//   - empty file          -> empty list, corrupt: false (fresh named volume)
//   - corrupt JSON        -> logged, empty list, corrupt: true, file left untouched
//   - non-array           -> logged, empty list, corrupt: true, file left untouched
//
// Returns { ids: string[], corrupt: boolean } so callers can distinguish
// "nothing saved yet" from "storage is corrupt and must not be overwritten."
export async function loadSaved(storageUrl = DEFAULT_STORAGE_URL) {
  let raw;
  try {
    raw = await readFile(storageUrl, "utf8");
  } catch (err) {
    if (err.code === "ENOENT") {
      return { ids: [], corrupt: false };
    }
    console.error(`[saved] Failed to read ${storageUrl}: ${err.message}`);
    return { ids: [], corrupt: true };
  }

  // A freshly created storage file (e.g. a named volume with no initial
  // content) is empty or whitespace-only. Treat it as "nothing saved yet,"
  // not as corrupt, so the first save can proceed.
  if (!raw || !raw.trim()) {
    return { ids: [], corrupt: false };
  }

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (parseErr) {
    console.error(
      `[saved] Corrupted JSON in ${storageUrl}: ${parseErr.message}. File left untouched.`
    );
    return { ids: [], corrupt: true };
  }

  if (!Array.isArray(parsed)) {
    console.error(
      `[saved] ${storageUrl} does not contain a JSON array. File left untouched.`
    );
    return { ids: [], corrupt: true };
  }

  const ids = parsed.filter((id) => typeof id === "string" && id.trim().length > 0);
  return { ids, corrupt: false };
}

// Saves a jobId. Idempotent: saving the same job twice keeps one copy.
// Throws if the storage file is corrupt (refuses to overwrite).
export async function saveJob(storageUrl, jobId) {
  if (typeof jobId !== "string" || jobId.trim().length === 0) {
    throw new Error("jobId must be a non-empty string");
  }

  return enqueue(async () => {
    const { ids, corrupt } = await loadSaved(storageUrl);
    if (corrupt) {
      throw new Error(
        `Storage file ${storageUrl} is corrupted and will not be overwritten.`
      );
    }
    if (ids.includes(jobId)) {
      return { jobId, alreadySaved: true };
    }
    ids.push(jobId);
    const tmp = tmpUrlFor(storageUrl);
    await writeFile(tmp, JSON.stringify(ids, null, 2), "utf8");
    await rename(tmp, storageUrl);
    return { jobId, alreadySaved: false };
  });
}

// Removes a jobId. Returns removed: false if the job was not saved.
// Throws if the storage file is corrupt (refuses to overwrite).
export async function removeJob(storageUrl, jobId) {
  if (typeof jobId !== "string" || jobId.trim().length === 0) {
    throw new Error("jobId must be a non-empty string");
  }

  return enqueue(async () => {
    const { ids, corrupt } = await loadSaved(storageUrl);
    if (corrupt) {
      throw new Error(
        `Storage file ${storageUrl} is corrupted and will not be overwritten.`
      );
    }
    const filtered = ids.filter((id) => id !== jobId);
    if (filtered.length === ids.length) {
      return { jobId, removed: false };
    }
    const tmp = tmpUrlFor(storageUrl);
    await writeFile(tmp, JSON.stringify(filtered, null, 2), "utf8");
    await rename(tmp, storageUrl);
    return { jobId, removed: true };
  });
}
