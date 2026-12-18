import { test, expect } from '@playwright/test';

test.use({ baseURL: 'http://localhost:3000' });

// Ensure each test starts with no saved jobs (server state persists across tests).
test.beforeEach(async ({ page }) => {
  const saved = await page.request.fetch('/api/saved');
  const savedJobs = await saved.json();
  for (const job of savedJobs) {
    await page.request.fetch(`/api/saved/${job.id}`, { method: 'DELETE' });
  }
});

test('page loads and shows 8 job cards', async ({ page }) => {
  const errors = [];
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  await page.goto('/');
  await expect(page.locator('#jobs .job-card')).toHaveCount(8);
  await expect(page.locator('#nav-jobs-count')).toHaveText('8');
  // No console errors
  expect(errors).toHaveLength(0);
});

test('search filters jobs', async ({ page }) => {
  await page.goto('/');
  await page.locator('#search').fill('finance');
  await page.waitForTimeout(200);
  await expect(page.locator('#jobs .job-card')).toHaveCount(1);
  await expect(page.locator('.job-title')).toHaveText('Finance Intern');
});

test('employment type filter works', async ({ page }) => {
  await page.goto('/');
  await page.selectOption('#filter-type', 'internship');
  await expect(page.locator('#jobs .job-card')).toHaveCount(8);
  await expect(page.locator('#nav-jobs-count')).toHaveText('8');
});

test('work arrangement filter works', async ({ page }) => {
  await page.goto('/');
  await page.selectOption('#filter-arrangement', 'remote');
  await expect(page.locator('#jobs .job-card')).toHaveCount(4);
});

test('quick filter chip is single-select', async ({ page }) => {
  await page.goto('/');
  // Click Remote chip
  await page.locator('.chip[data-quick-filter="remote"]').click();
  await expect(page.locator('.chip[data-quick-filter="remote"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#jobs .job-card')).toHaveCount(4);
  // Click Internship chip - should deactivate Remote
  await page.locator('.chip[data-quick-filter="internship"]').click();
  await expect(page.locator('.chip[data-quick-filter="remote"]')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.chip[data-quick-filter="internship"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#jobs .job-card')).toHaveCount(8);
  // Click the same chip again - should return to all
  await page.locator('.chip[data-quick-filter="internship"]').click();
  await expect(page.locator('.chip[data-quick-filter="internship"]')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#jobs .job-card')).toHaveCount(8);
});

test('clear filters resets all filters', async ({ page }) => {
  await page.goto('/');
  await page.locator('#search').fill('finance');
  await page.waitForTimeout(200);
  await expect(page.locator('#jobs .job-card')).toHaveCount(1);
  await page.locator('#clear-filters').click();
  await expect(page.locator('#jobs .job-card')).toHaveCount(8);
  await expect(page.locator('#search')).toHaveValue('');
});

test('save and unsave a job', async ({ page }) => {
  await page.goto('/');
  const saveBtn = page.locator('#jobs .job-card').first().locator('.btn-save');
  await expect(saveBtn).toHaveText('Save');
  await saveBtn.click();
  await expect(saveBtn).toHaveText('Unsave');
  await expect(saveBtn).toHaveClass(/saved/);
  // Navigate to Saved Jobs
  await page.locator('.nav-item[data-tab="saved"]').click();
  await expect(page.locator('#saved-list .saved-item')).toHaveCount(1);
  // Unsave from saved list
  await page.locator('#saved-list .btn-remove').click();
  await expect(page.locator('#saved-list .saved-item')).toHaveCount(0);
  await expect(page.locator('#saved-empty')).toBeVisible();
});

test('saved jobs persist across refresh', async ({ page }) => {
  await page.goto('/');
  await page.locator('#jobs .job-card').first().locator('.btn-save').click();
  await page.reload();
  await page.locator('.nav-item[data-tab="saved"]').click();
  await expect(page.locator('#saved-list .saved-item')).toHaveCount(1);
});

test('empty state when no jobs match', async ({ page }) => {
  await page.goto('/');
  await page.locator('#search').fill('nonexistentjobxyz');
  await page.waitForTimeout(200);
  await expect(page.locator('#jobs .empty')).toBeVisible();
});

test('mobile sidebar toggle', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto('/');
  await page.locator('#menu-toggle').click();
  await expect(page.locator('#sidebar')).toHaveClass(/open/);
  // Click the overlay outside the sidebar (sidebar is 240px wide, viewport 375px)
  await page.click('#overlay', { position: { x: 300, y: 100 } });
  await expect(page.locator('#sidebar')).not.toHaveClass(/open/);
});

test('save button shows saved state after save', async ({ page }) => {
  await page.goto('/');
  const firstCard = page.locator('#jobs .job-card').first();
  const saveBtn = firstCard.locator('.btn-save');
  await saveBtn.click();
  // Wait for the async save to complete and button to update
  await expect(saveBtn).toHaveText('Unsave', { timeout: 5000 });
  await expect(saveBtn).toHaveClass(/saved/);
  // The button should be in the title row
  await expect(firstCard.locator('.job-title-row .btn-save')).toBeVisible();
});
