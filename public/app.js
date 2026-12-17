const jobsList = document.getElementById("jobs");
const search = document.getElementById("search");
const savedList = document.getElementById("saved-list");
const savedEmpty = document.getElementById("saved-empty");
const savedLoading = document.getElementById("saved-loading");
const savedError = document.getElementById("saved-error");

// Set of saved job ids, kept in sync with the server.
let savedIds = new Set();
// Prevents overlapping save/remove requests.
let inFlight = false;
// Debounce timer for search input.
let searchTimer = null;

async function fetchJson(path, options) {
  const res = await fetch(path, options);
  if (!res.ok) {
    throw new Error(`API error ${res.status}`);
  }
  return res.json();
}

// Loads saved jobs from the server and re-renders both lists so the
// save buttons and saved list stay synchronized.
async function loadSavedJobs() {
  savedLoading.hidden = false;
  savedError.hidden = true;
  try {
    const savedJobs = await fetchJson("/api/saved");
    savedIds = new Set(savedJobs.map((j) => j.id));
    renderSavedList(savedJobs);
    savedCount.textContent = `(${savedJobs.length})`;
  } catch (err) {
    savedError.textContent = `Failed to load saved jobs: ${err.message}`;
    savedError.hidden = false;
  } finally {
    savedLoading.hidden = true;
  }
}

function renderJobsList(jobs) {
  jobsList.innerHTML = "";
  for (const job of jobs) {
    const li = document.createElement("li");
    li.className = "job-card";
    li.innerHTML = `
      <h2 class="job-title">${escapeHtml(job.title)}</h2>
      <p class="job-meta">
        <span>${escapeHtml(job.company)}</span>
        <span>${escapeHtml(job.location)}</span>
        <span class="job-stipend">Rs ${job.stipend.toLocaleString("en-IN")} a month</span>
      </p>
      <div class="job-actions">
        <button type="button" class="save" data-action="toggle-save" data-job-id="${escapeHtml(job.id)}" aria-label="${savedIds.has(job.id) ? "Unsave" : "Save"} ${escapeHtml(job.title)}">
          ${savedIds.has(job.id) ? "Unsave" : "Save"}
        </button>
      </div>
    `;
    jobsList.append(li);
  }
}

function renderSavedList(jobs) {
  savedList.innerHTML = "";
  if (jobs.length === 0) {
    savedEmpty.hidden = false;
    return;
  }
  savedEmpty.hidden = true;
  for (const job of jobs) {
    const li = document.createElement("li");
    li.className = "saved-item";
    li.innerHTML = `
      <div class="saved-item-info">
        <h3 class="saved-item-title">${escapeHtml(job.title)}</h3>
        <p class="saved-item-meta">${escapeHtml(job.company)} &middot; ${escapeHtml(job.location)} &middot; Rs ${job.stipend.toLocaleString("en-IN")} a month</p>
      </div>
      <button type="button" class="remove" data-action="remove" data-job-id="${escapeHtml(job.id)}" aria-label="Remove ${escapeHtml(job.title)} from saved jobs">Remove</button>
    `;
    savedList.append(li);
  }
}

// Escapes HTML to prevent XSS when rendering job data from the server.
function escapeHtml(unsafe) {
  return String(unsafe)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

async function show(query = "") {
  try {
    const res = await fetch(`/api/jobs?q=${encodeURIComponent(query)}`);
    if (!res.ok) {
      throw new Error(`Failed to load jobs: HTTP ${res.status}`);
    }
    const jobs = await res.json();
    renderJobsList(jobs);
  } catch (err) {
    jobsList.innerHTML = "";
    const li = document.createElement("li");
    li.textContent = `Failed to load jobs: ${err.message}`;
    li.setAttribute("role", "status");
    li.setAttribute("aria-live", "polite");
    jobsList.append(li);
  }
}

// Saves or unsaves a job. `save` true => POST, false => DELETE.
// After success, reloads saved jobs and refreshes the job list so both
// lists stay synchronized.
async function toggleSave(jobId, save) {
  if (inFlight) return;
  inFlight = true;
  try {
    const method = save ? "POST" : "DELETE";
    const path = save
      ? "/api/saved"
      : `/api/saved/${encodeURIComponent(jobId)}`;
    const options = save
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ jobId }),
        }
      : { method: "DELETE" };
    await fetchJson(path, options);
    await loadSavedJobs();
    show(search.value);
  } finally {
    inFlight = false;
  }
}

// Initial load: saved jobs first so save buttons render in the correct state,
// then the job list.
async function init() {
  await loadSavedJobs();
  show(search.value);
}
init();

let lastSearchValue = "";
search.addEventListener("input", (event) => {
  const value = event.target.value;
  if (value === lastSearchValue) return;
  lastSearchValue = value;
  if (searchTimer) clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    show(value);
  }, 150);
});

// Delegated click handler for Save/Unsave and Remove buttons.
document.body.addEventListener("click", async (event) => {
  const button = event.target.closest("button[data-action]");
  if (!button) return;
  const action = button.dataset.action;
  const jobId = button.dataset.jobId;
  if (!jobId) return;
  button.disabled = true;
  try {
    if (action === "toggle-save") {
      await toggleSave(jobId, !savedIds.has(jobId));
    } else if (action === "remove") {
      await toggleSave(jobId, false);
    }
  } finally {
    button.disabled = false;
  }
});
