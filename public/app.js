const jobsList = document.getElementById('jobs');
const search = document.getElementById('search');
const savedList = document.getElementById('saved-list');
const savedEmpty = document.getElementById('saved-empty');
const savedLoading = document.getElementById('saved-loading');
const savedError = document.getElementById('saved-error');
const savedCount = document.getElementById('saved-count');
const filterType = document.getElementById('filter-type');
const filterDuration = document.getElementById('filter-duration');
const filterRole = document.getElementById('filter-role');
const filterArrangement = document.getElementById('filter-arrangement');
const clearFiltersBtn = document.getElementById('clear-filters');
const quickFilterChips = document.querySelectorAll('.chip[data-quick-filter]');

// Navigation
const sidebar = document.getElementById('sidebar');
const overlay = document.getElementById('overlay');
const menuToggle = document.getElementById('menu-toggle');
const navItems = document.querySelectorAll('.nav-item');
const jobsSection = document.querySelector('.content > .content-scroll');
const savedPanel = document.getElementById('saved-jobs-panel');

let activeTab = 'jobs';

// Set of saved job ids, kept in sync with the server.
let savedIds = new Set();
// All jobs fetched from API (cached for client-side filtering). Job objects
// already carry employmentType, duration, role, and workArrangement from the
// server, so no client-side fabrication is needed.
let allJobs = [];
// Current filter state.
let currentFilters = {
  search: '',
  type: '',
  duration: '',
  role: '',
  arrangement: '',
  quickFilter: 'all'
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

// Loads saved jobs from the server and re-renders both lists so the
// save buttons and saved list stay synchronized.
async function loadSavedJobs() {
  savedLoading.hidden = false;
  savedError.hidden = true;
  try {
    const savedJobs = await fetchJson('/api/saved');
    savedIds = new Set(savedJobs.map(j => j.id));
    renderSavedList(savedJobs);
    savedCount.textContent = '(' + savedJobs.length + ')';
    updateNavCounts(savedJobs.length);
  } catch (err) {
    savedError.textContent = 'Failed to load saved jobs: ' + err.message;
    savedError.hidden = false;
  } finally {
    savedLoading.hidden = true;
  }
}

function updateNavCounts(savedCount, displayedJobCount) {
  const savedEl = document.getElementById('nav-saved-count');
  const jobsEl = document.getElementById('nav-jobs-count');
  if (savedEl) savedEl.textContent = savedCount;
  if (jobsEl) jobsEl.textContent = displayedJobCount ?? allJobs.length;
}

// Populates filter dropdowns with unique values from job data.
function populateFilters(jobs) {
  const types = new Set(), durations = new Set(), roles = new Set(), arrangements = new Set();
  for (const job of jobs) {
    types.add(job.employmentType);
    durations.add(job.duration);
    roles.add(job.role);
    arrangements.add(job.workArrangement);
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
}

function populateSelect(select, options) {
  const firstOption = select.querySelector('option[value=""]');
  select.innerHTML = '';
  if (firstOption) select.appendChild(firstOption);
  for (const opt of options) {
    const option = document.createElement('option');
    option.value = opt;
    option.textContent = formatFilterLabel(opt, select.id);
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
    if (currentFilters.type && job.employmentType !== currentFilters.type) return false;
    if (currentFilters.duration && job.duration !== currentFilters.duration) return false;
    if (currentFilters.role && job.role !== currentFilters.role) return false;
    if (currentFilters.arrangement && job.workArrangement !== currentFilters.arrangement) return false;
    if (currentFilters.quickFilter !== 'all') {
      switch (currentFilters.quickFilter) {
        case 'remote': if (job.workArrangement !== 'remote') return false; break;
        case 'internship': if (job.employmentType !== 'internship') return false; break;
        case 'fulltime': if (job.employmentType !== 'fulltime') return false; break;
        case 'parttime': if (job.employmentType !== 'parttime') return false; break;
      }
    }
    return true;
  });
}

// Renders job count badge on quick filter chips.
function updateQuickFilterCounts() {
  const counts = {
    all: allJobs.length,
    remote: allJobs.filter(j => j.workArrangement === 'remote').length,
    internship: allJobs.filter(j => j.employmentType === 'internship').length,
    fulltime: allJobs.filter(j => j.employmentType === 'fulltime').length,
    parttime: allJobs.filter(j => j.employmentType === 'parttime').length
  };
  for (const chip of quickFilterChips) {
    const filter = chip.dataset.quickFilter;
    const countEl = chip.querySelector('.count');
    if (countEl) countEl.textContent = counts[filter] || 0;
    if (counts[filter] === 0 && filter !== 'all') { chip.disabled = true; chip.style.opacity = '0.4'; }
    else { chip.disabled = false; chip.style.opacity = ''; }
  }
}

// Applies all filters and renders the job list.
function applyFiltersAndRender() {
  const filtered = filterJobs(allJobs);
  renderJobsList(filtered);
  updateNavCounts(savedIds.size, filtered.length);
}

// Renders the job list with the new horizontal layout.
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
    li.innerHTML = '<div class="job-card-header"><div class="job-card-main"><div class="job-title-row"><h2 class="job-title">' + escapeHtml(job.title) + '</h2><button type="button" class="btn-save ' + (isSaved ? 'saved' : '') + '" data-action="toggle-save" data-job-id="' + escapeHtml(job.id) + '" aria-label="' + (isSaved ? 'Unsave' : 'Save') + ' ' + escapeHtml(job.title) + '">' + (isSaved ? 'Unsave' : 'Save') + '</button><span class="job-stipend">₹' + job.stipend.toLocaleString('en-IN') + '/month</span></div><p class="job-company">' + escapeHtml(job.company) + '</p><div class="job-divider"></div><div class="job-badges">' + renderBadge(job.workArrangement, 'arrangement') + renderBadge(job.duration, 'duration') + renderBadge(job.employmentType, 'type') + '</div></div></div>';
    jobsList.append(li);
  }
}

function renderBadge(value, type) {
  const map = { arrangement: { remote: { label: 'Remote', class: 'badge--remote' }, hybrid: { label: 'Hybrid', class: 'badge--hybrid' }, onsite: { label: 'On-site', class: 'badge--onsite' } }, duration: { label: value, class: 'badge--duration' }, type: { internship: { label: 'Internship', class: 'badge--type' }, fulltime: { label: 'Full-time', class: 'badge--type' }, parttime: { label: 'Part-time', class: 'badge--type' }, contract: { label: 'Contract', class: 'badge--type' } } };
  const config = map[type][value] || { label: value, class: 'badge' };
  return '<span class="badge ' + config.class + '">' + escapeHtml(config.label) + '</span>';
}

function renderSavedList(jobs) {
  savedList.innerHTML = '';
  if (jobs.length === 0) { savedEmpty.hidden = false; return; }
  savedEmpty.hidden = true;
  for (const job of jobs) {
    const li = document.createElement('li');
    li.className = 'saved-item';
    const badges = [renderBadge(job.workArrangement, 'arrangement'), renderBadge(job.duration, 'duration'), renderBadge(job.employmentType, 'type')].join(' ');
    li.innerHTML = '<div class="saved-item-info"><h3 class="saved-item-title">' + escapeHtml(job.title) + '</h3><div class="saved-item-meta">' + escapeHtml(job.company) + ' · ' + escapeHtml(job.location) + ' · ₹' + job.stipend.toLocaleString('en-IN') + '/month · ' + badges + '</div><button type="button" class="btn-remove" data-action="remove" data-job-id="' + escapeHtml(job.id) + '" aria-label="Remove ' + escapeHtml(job.title) + ' from saved jobs">Remove</button>';
    savedList.append(li);
  }
}

function escapeHtml(unsafe) {
  return String(unsafe).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
}

// Fetches all jobs and applies filters. Job attributes (employmentType,
// duration, role, workArrangement) come from the server, so no client-side
// fabrication is needed.
async function show(query = '') {
  currentFilters.search = query;
  // Loading state while fetching.
  jobsList.innerHTML = '';
  const loadingLi = document.createElement('li');
  loadingLi.className = 'loading';
  loadingLi.textContent = 'Loading jobs…';
  loadingLi.setAttribute('role', 'status');
  loadingLi.setAttribute('aria-live', 'polite');
  jobsList.append(loadingLi);
  try {
    const res = await fetch('/api/jobs?q=' + encodeURIComponent(query));
    if (!res.ok) throw new Error('Failed to load jobs: HTTP ' + res.status);
    const jobs = await res.json();
    allJobs = jobs;
    populateFilters(allJobs);
    updateQuickFilterCounts();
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

function switchTab(tab) {
  if (activeTab === tab) return;
  activeTab = tab;

  // Update nav items
  for (const item of navItems) {
    const isActive = item.dataset.tab === tab;
    item.classList.toggle('active', isActive);
    item.setAttribute('aria-pressed', isActive);
  }

  // Show/hide panels
  if (tab === 'saved') {
    jobsSection.style.display = 'none';
    savedPanel.hidden = false;
    loadSavedJobs();
  } else {
    jobsSection.style.display = '';
    savedPanel.hidden = true;
    applyFiltersAndRender();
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
  currentFilters = { search: '', type: '', duration: '', role: '', arrangement: '', quickFilter: 'all' };
  search.value = '';
  filterType.value = '';
  filterDuration.value = '';
  filterRole.value = '';
  filterArrangement.value = '';
  for (const chip of quickFilterChips) {
    chip.classList.toggle('active', chip.dataset.quickFilter === 'all');
    chip.setAttribute('aria-pressed', chip.dataset.quickFilter === 'all');
  }
  // Search is server-side, so refetch all jobs without a query.
  show('');
}

async function init() {
  await loadSavedJobs();
  show(search.value);

  // Mobile menu toggle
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

  // Navigation tabs
  for (const item of navItems) {
    item.addEventListener('click', () => {
      switchTab(item.dataset.tab);
      // Close mobile sidebar
      sidebar.classList.remove('open');
      overlay.classList.remove('open');
      menuToggle.setAttribute('aria-expanded', 'false');
    });
  }

  // Search input with debounce
  let lastSearchValue = '';
  search.addEventListener('input', (e) => {
    const value = e.target.value;
    if (value === lastSearchValue) return;
    lastSearchValue = value;
    if (searchTimer) clearTimeout(searchTimer);
    searchTimer = setTimeout(() => show(value), 150);
  });

  // Filter dropdowns
  filterType.addEventListener('change', () => { currentFilters.type = filterType.value; applyFiltersAndRender(); });
  filterDuration.addEventListener('change', () => { currentFilters.duration = filterDuration.value; applyFiltersAndRender(); });
  filterRole.addEventListener('change', () => { currentFilters.role = filterRole.value; applyFiltersAndRender(); });
  filterArrangement.addEventListener('change', () => { currentFilters.arrangement = filterArrangement.value; applyFiltersAndRender(); });

  // Quick filter chips — explicit single-select. Clicking a chip activates
  // it and deactivates every other non-"all" chip. Clicking the already
  // active chip returns to "all". The visual active state always matches
  // currentFilters.quickFilter.
  for (const chip of quickFilterChips) {
    chip.addEventListener('click', () => {
      const filter = chip.dataset.quickFilter;
      const allChip = document.querySelector('.chip[data-quick-filter="all"]');

      if (filter === 'all') {
        // Already on "all": nothing to do.
        if (currentFilters.quickFilter === 'all') return;
        for (const c of quickFilterChips) {
          const isAll = c.dataset.quickFilter === 'all';
          c.classList.toggle('active', isAll);
          c.setAttribute('aria-pressed', isAll);
        }
        currentFilters.quickFilter = 'all';
      } else {
        // Toggle: clicking the active chip returns to "all".
        if (currentFilters.quickFilter === filter) {
          chip.classList.remove('active');
          chip.setAttribute('aria-pressed', 'false');
          allChip.classList.add('active');
          allChip.setAttribute('aria-pressed', 'true');
          currentFilters.quickFilter = 'all';
        } else {
          // Deactivate every non-"all" chip, then activate the clicked one.
          for (const c of quickFilterChips) {
            const isClicked = c === chip;
            c.classList.toggle('active', isClicked && c.dataset.quickFilter !== 'all');
            c.setAttribute('aria-pressed', isClicked && c.dataset.quickFilter !== 'all');
          }
          allChip.classList.remove('active');
          allChip.setAttribute('aria-pressed', 'false');
          currentFilters.quickFilter = filter;
        }
      }
      applyFiltersAndRender();
    });
  }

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