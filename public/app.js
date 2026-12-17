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
    li.textContent = `${job.title} at ${job.company}, ${job.location}. Rs ${job.stipend.toLocaleString("en-IN")} a month. `;
    const actions = document.createElement("div");
    actions.className = "job-actions";
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.action = "toggle-save";
    button.dataset.jobId = job.id;
    button.textContent = savedIds.has(job.id) ? "Unsave" : "Save";
    actions.appendChild(button);
    li.appendChild(actions);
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
    li.textContent = `${job.title} at ${job.company}, ${job.location}. Rs ${job.stipend.toLocaleString("en-IN")} a month. `;
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.action = "remove";
    button.dataset.jobId = job.id;
    button.textContent = "Remove";
    button.className = "remove";
    li.appendChild(button);
    savedList.append(li);
  }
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

search.addEventListener("input", () => show(search.value));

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
