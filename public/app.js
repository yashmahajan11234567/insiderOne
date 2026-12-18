const jobsList = document.getElementById('jobs');
const searchInput = document.getElementById('search');
const locationSelect = document.getElementById('location');
const searchForm = document.querySelector('.search-form');
const btnSearch = document.querySelector('.btn-search');
const savedList = document.getElementById('saved-list');
const savedEmpty = document.getElementById('saved-empty');
const savedCountEl = document.getElementById('saved-count');
const filterType = document.getElementById('filter-type');
const filterDuration = document.getElementById('filter-duration');
const filterRole = document.getElementById('filter-role');
const filterArrangement = document.getElementById('filter-arrangement');
const clearFiltersBtn = document.getElementById('clear-filters');
const activeFiltersEl = document.getElementById('active-filters');
const resultsCountEl = document.getElementById('results-count');

// Sidebar / drawer
const sidebar = document.getElementById('sidebar');
const overlay = document.getElementById('overlay');
const menuToggle = document.getElementById('menu-toggle');

// Set of saved job ids, kept in sync with the server.
let savedIds = new Set();
// All jobs fetched from API (cached for client-side filtering).
let allJobs = [];
// Current filter state.
let currentFilters = {
  search: '',
  location: '',
  type: '',
  duration: '',
  role: '',
  arrangement: ''
};
// Prevents overlapping save/remove requests.
let inFlight = false;
// Debounce timer for search input.
let searchTimer = null;

async function fetchJson(path, options) {
  const res = await fetch(path, options);
  if (!res.ok) throw new Error('API error ' + res.status);
  return res.json();
}

// Loads saved jobs from the server and re-renders the sidebar.
async function loadSavedJobs() {
  try {
    const savedJobs = await fetchJson('/api/saved');
    savedIds = new Set(savedJobs.map(j => j.id));
    renderSavedList(savedJobs);
    savedCountEl.textContent = savedJobs.length;
  } catch (err) {
    console.error('Failed to load saved jobs:', err);
  }
}

// Populates filter dropdowns with unique values from job data.
function populateFilters(jobs) {
  const types = new Set(), durations = new Set(), roles = new Set(), arrangements = new Set();
  const locations = new Set();
  for (const job of jobs) {
    types.add(job.employmentType);
    durations.add(job.duration);
    roles.add(job.role);
    arrangements.add(job.workArrangement);
    locations.add(job.location);
  }
  const sortOptions = (set, customOrder = null) => {
    const arr = [...set];
    if (customOrder) return arr.sort((a, b) => {
      const ia = customOrder.indexOf(a), ib = customOrder.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.localeCompare(b);
    });
    return arr.sort();
  };
  const typeOrder = ['internship', 'fulltime', 'parttime', 'contract'];
  const durationOrder = ['1 month', '2 months', '3 months', '4 months', '5 months', '6 months'];
  const arrangementOrder = ['remote', 'hybrid', 'onsite'];
  populateSelect(filterType, sortOptions(types, typeOrder));
  populateSelect(filterDuration, sortOptions(durations, durationOrder));
  populateSelect(filterRole, sortOptions(roles));
  populateSelect(filterArrangement, sortOptions(arrangements, arrangementOrder));
  populateSelect(locationSelect, sortOptions(locations), true);
}

function populateSelect(select, options, isLocation = false) {
  const firstOption = select.querySelector('option[value=""]');
  select.innerHTML = '';
  if (firstOption) select.appendChild(firstOption);
  for (const opt of options) {
    const option = document.createElement('option');
    option.value = opt;
    option.textContent = isLocation ? opt : formatFilterLabel(opt, select.id);
    select.appendChild(option);
  }
}

function formatFilterLabel(value, filterId) {
  switch (filterId) {
    case 'filter-type': return value.charAt(0).toUpperCase() + value.slice(1).replace('fulltime', 'Full-time').replace('parttime', 'Part-time');
    case 'filter-duration': return value;
    case 'filter-role': return value;
    case 'filter-arrangement': return value.charAt(0).toUpperCase() + value.slice(1);
    default: return value;
  }
}

// Filters jobs based on current filter state.
function filterJobs(jobs) {
  return jobs.filter(job => {
    if (currentFilters.search) {
      const q = currentFilters.search.toLowerCase();
      if (!job.title.toLowerCase().includes(q) && !job.company.toLowerCase().includes(q) && !job.location.toLowerCase().includes(q)) return false;
    }
    if (currentFilters.location && job.location !== currentFilters.location) return false;
    if (currentFilters.type && job.employmentType !== currentFilters.type) return false;
    if (currentFilters.duration && job.duration !== currentFilters.duration) return false;
    if (currentFilters.role && job.role !== currentFilters.role) return false;
    if (currentFilters.arrangement && job.workArrangement !== currentFilters.arrangement) return false;
    return true;
  });
}

// Renders active filter chips.
function renderActiveFilters() {
  activeFiltersEl.innerHTML = '';
  const chips = [];
  if (currentFilters.search) chips.push({ label: 'Search: "' + currentFilters.search + '"', key: 'search', value: currentFilters.search });
  if (currentFilters.location) chips.push({ label: 'Location: ' + currentFilters.location, key: 'location', value: currentFilters.location });
  if (currentFilters.type) chips.push({ label: 'Type: ' + formatFilterLabel(currentFilters.type, 'filter-type'), key: 'type', value: currentFilters.type });
  if (currentFilters.duration) chips.push({ label: 'Duration: ' + currentFilters.duration, key: 'duration', value: currentFilters.duration });
  if (currentFilters.role) chips.push({ label: 'Role: ' + currentFilters.role, key: 'role', value: currentFilters.role });
  if (currentFilters.arrangement) chips.push({ label: 'Arrangement: ' + formatFilterLabel(currentFilters.arrangement, 'filter-arrangement'), key: 'arrangement', value: currentFilters.arrangement });

  for (const chip of chips) {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'filter-chip';
    el.setAttribute('aria-label', 'Remove ' + chip.label + ' filter');
    el.innerHTML = escapeHtml(chip.label) + '<button type="button" class="filter-chip-remove" data-remove-filter="' + chip.key + '" aria-label="Remove ' + chip.label + ' filter">×</button>';
    activeFiltersEl.appendChild(el);
  }
}

// Event delegation for filter chip remove buttons.
activeFiltersEl.addEventListener('click', (e) => {
  const removeBtn = e.target.closest('.filter-chip-remove');
  if (removeBtn) {
    e.preventDefault();
    const key = removeBtn.dataset.removeFilter;
    removeFilter(key);
  }
});

function removeFilter(key) {
  currentFilters[key] = '';
  // Reset corresponding select
  switch (key) {
    case 'search':
      searchInput.value = '';
      // Server-side search filtered allJobs, so re-fetch without query
      show('');
      return;
    case 'location': locationSelect.value = ''; break;
    case 'type': filterType.value = ''; break;
    case 'duration': filterDuration.value = ''; break;
    case 'role': filterRole.value = ''; break;
    case 'arrangement': filterArrangement.value = ''; break;
  }
  applyFiltersAndRender();
}

// Applies all filters and renders the job list.
function applyFiltersAndRender() {
  const filtered = filterJobs(allJobs);
  renderJobsList(filtered);
  resultsCountEl.textContent = filtered.length + ' result' + (filtered.length !== 1 ? 's' : '');
  renderActiveFilters();
}

// Company initial avatar
function companyInitial(company) {
  const parts = (company || '').split(/\s+/);
  let initials = '';
  for (const p of parts) { if (p) initials += p.charAt(0); }
  return initials.toUpperCase().slice(0, 2) || '?';
}

// Renders the job list as a responsive grid.
function renderJobsList(jobs) {
  jobsList.innerHTML = '';
  if (jobs.length === 0) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = 'No jobs match your filters.';
    li.setAttribute('role', 'status');
    li.setAttribute('aria-live', 'polite');
    jobsList.append(li);
    return;
  }
  for (const job of jobs) {
    const li = document.createElement('li');
    li.className = 'job-card';
    const isSaved = savedIds.has(job.id);
    li.innerHTML =
      '<div class="job-header-row">' +
      '<div class="job-identity">' +
      '<div class="job-avatar" aria-hidden="true">' + escapeHtml(companyInitial(job.company)) + '</div>' +
      '<div class="job-main">' +
      '<h2 class="job-title">' + escapeHtml(job.title) + '</h2>' +
      '<p class="job-company">' + escapeHtml(job.company) + '</p>' +
      '</div>' +
      '</div>' +
      '<button type="button" class="btn-save ' + (isSaved ? 'saved' : '') + '" data-action="toggle-save" data-job-id="' + escapeHtml(job.id) + '" aria-label="' + (isSaved ? 'Unsave' : 'Save') + ' ' + escapeHtml(job.title) + '">' +
      (isSaved ? 'Saved' : 'Save') +
      '</button>' +
      '</div>' +
      '<div class="job-meta">' +
      '<span>' + escapeHtml(job.location) + '</span>' +
      '<span>₹' + job.stipend.toLocaleString('en-IN') + '/month</span>' +
      '</div>' +
      '<div class="job-badges">' +
      renderBadge(job.workArrangement, 'arrangement') +
      renderBadge(job.employmentType, 'type') +
      renderBadge(job.duration, 'duration') +
      '</div>';
    jobsList.append(li);
  }
}

function renderBadge(value, type) {
  const map = {
    arrangement: { remote: { label: 'Remote', class: 'badge--arrangement' }, hybrid: { label: 'Hybrid', class: 'badge--arrangement' }, onsite: { label: 'On-site', class: 'badge--arrangement' } },
    duration: { label: value, class: 'badge--duration' },
    type: { internship: { label: 'Internship', class: 'badge--type' }, fulltime: { label: 'Full-time', class: 'badge--type' }, parttime: { label: 'Part-time', class: 'badge--type' }, contract: { label: 'Contract', class: 'badge--type' } }
  };
  const config = map[type][value] || { label: value, class: 'badge' };
  return '<span class="badge ' + config.class + '">' + escapeHtml(config.label) + '</span>';
}

function renderSavedList(jobs) {
  savedList.innerHTML = '';
  const hasJobs = jobs.length > 0;
  // Use inline style (higher specificity than #saved-empty CSS rule) to reliably
  // show/hide the empty-state message regardless of CSS cascade.
  savedEmpty.style.display = hasJobs ? 'none' : 'flex';
  savedEmpty.hidden = !hasJobs;
  if (!hasJobs) return;
  for (const job of jobs) {
    const li = document.createElement('li');
    li.className = 'saved-item';
    li.innerHTML =
      '<div class="saved-item-info">' +
      '<h3 class="saved-item-title">' + escapeHtml(job.title) + '</h3>' +
      '<div class="saved-item-meta">' +
      '<span>' + escapeHtml(job.company) + '</span>' +
      '<span>' + escapeHtml(job.location) + '</span>' +
      '<span>₹' + job.stipend.toLocaleString('en-IN') + '/month</span>' +
      '</div>' +
      '</div>' +
      '<button type="button" class="btn-remove-saved" data-action="remove" data-job-id="' + escapeHtml(job.id) + '" aria-label="Remove ' + escapeHtml(job.title) + ' from saved jobs">Remove</button>';
    savedList.append(li);
  }
}

function escapeHtml(unsafe) {
  return String(unsafe).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
}

// Fetches all jobs and applies filters.
async function show(query = '') {
  currentFilters.search = query;
  jobsList.innerHTML = '';
  const loadingLi = document.createElement('li');
  loadingLi.className = 'loading';
  loadingLi.textContent = 'Loading jobs…';
  loadingLi.setAttribute('role', 'status');
  loadingLi.setAttribute('aria-live', 'polite');
  jobsList.append(loadingLi);
  try {
    const qs = new URLSearchParams();
    if (query) qs.set('q', query);
    const res = await fetch('/api/jobs?' + qs.toString());
    if (!res.ok) throw new Error('Failed to load jobs: HTTP ' + res.status);
    const jobs = await res.json();
    allJobs = jobs;
    populateFilters(allJobs);
    applyFiltersAndRender();
  } catch (err) {
    jobsList.innerHTML = '';
    const li = document.createElement('li');
    li.textContent = 'Failed to load jobs: ' + err.message;
    li.setAttribute('role', 'status');
    li.setAttribute('aria-live', 'polite');
    jobsList.append(li);
  }
}

async function toggleSave(jobId, save) {
  if (inFlight) return;
  inFlight = true;
  try {
    const path = save ? '/api/saved' : '/api/saved/' + encodeURIComponent(jobId);
    const options = save ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jobId }) } : { method: 'DELETE' };
    await fetchJson(path, options);
    await loadSavedJobs();
    applyFiltersAndRender();
  } finally { inFlight = false; }
}

function clearFilters() {
  currentFilters = { search: '', location: '', type: '', duration: '', role: '', arrangement: '' };
  searchInput.value = '';
  locationSelect.value = '';
  filterType.value = '';
  filterDuration.value = '';
  filterRole.value = '';
  filterArrangement.value = '';
  activeFiltersEl.innerHTML = '';
  show('');
}

async function init() {
  await loadSavedJobs();
  show(searchInput.value);

  // Mobile drawer toggle
  menuToggle.addEventListener('click', () => {
    const open = !sidebar.classList.contains('open');
    sidebar.classList.toggle('open', open);
    overlay.classList.toggle('open', open);
    menuToggle.setAttribute('aria-expanded', open);
  });

  overlay.addEventListener('click', () => {
    sidebar.classList.remove('open');
    overlay.classList.remove('open');
    menuToggle.setAttribute('aria-expanded', 'false');
  });

  // Search form submission (header)
  searchForm.addEventListener('submit', (e) => {
    e.preventDefault();
    show(searchInput.value);
  });

  // Search input with debounce
  let lastSearchValue = '';
  searchInput.addEventListener('input', (e) => {
    const value = e.target.value;
    if (value === lastSearchValue) return;
    lastSearchValue = value;
    if (searchTimer) clearTimeout(searchTimer);
    searchTimer = setTimeout(() => show(value), 150);
  });

  // Location selector
  locationSelect.addEventListener('change', () => {
    currentFilters.location = locationSelect.value;
    applyFiltersAndRender();
  });

  // Filter dropdowns
  filterType.addEventListener('change', () => { currentFilters.type = filterType.value; applyFiltersAndRender(); });
  filterDuration.addEventListener('change', () => { currentFilters.duration = filterDuration.value; applyFiltersAndRender(); });
  filterRole.addEventListener('change', () => { currentFilters.role = filterRole.value; applyFiltersAndRender(); });
  filterArrangement.addEventListener('change', () => { currentFilters.arrangement = filterArrangement.value; applyFiltersAndRender(); });

  // Clear filters button
  clearFiltersBtn.addEventListener('click', clearFilters);

  // Delegated click handler for Save/Unsave and Remove buttons.
  document.body.addEventListener('click', async (e) => {
    const button = e.target.closest('button[data-action]');
    if (!button) return;
    const action = button.dataset.action, jobId = button.dataset.jobId;
    if (!jobId) return;
    button.disabled = true;
    try {
      if (action === 'toggle-save') await toggleSave(jobId, !savedIds.has(jobId));
      else if (action === 'remove') await toggleSave(jobId, false);
    } finally { button.disabled = false; }
  });
}

init();