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

test('page loads with Insider Jobs branding and 8 job cards', async ({ page }) => {
  const errors = [];
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  await page.goto('/');
  await expect(page.locator('.brand-wordmark')).toHaveText('Insider Jobs');
  await expect(page.locator('h1')).toHaveText('Explore opportunities');
  await expect(page.locator('#jobs .job-card')).toHaveCount(8);
  await expect(page.locator('#results-count')).toHaveText('8 results');
  await expect(page.locator('#saved-count')).toHaveText('0');
  expect(errors).toHaveLength(0);
});

test('search filters jobs', async ({ page }) => {
  await page.goto('/');
  await page.locator('#search').fill('finance');
  await page.waitForTimeout(200);
  await expect(page.locator('#jobs .job-card')).toHaveCount(1);
  await expect(page.locator('.job-title')).toHaveText('Finance Intern');
});

test('location filter works', async ({ page }) => {
  await page.goto('/');
  await page.selectOption('#location', 'Remote');
  await expect(page.locator('#jobs .job-card')).toHaveCount(4);
});

test('employment type filter works', async ({ page }) => {
  await page.goto('/');
  await page.selectOption('#filter-type', 'internship');
  await expect(page.locator('#jobs .job-card')).toHaveCount(8);
});

test('work arrangement filter works', async ({ page }) => {
  await page.goto('/');
  await page.selectOption('#filter-arrangement', 'remote');
  await expect(page.locator('#jobs .job-card')).toHaveCount(4);
});

test('clear all filters resets everything', async ({ page }) => {
  await page.goto('/');
  await page.locator('#search').fill('finance');
  await page.waitForTimeout(200);
  await expect(page.locator('#jobs .job-card')).toHaveCount(1);
  await page.locator('#clear-filters').click();
  await expect(page.locator('#jobs .job-card')).toHaveCount(8);
  await expect(page.locator('#search')).toHaveValue('');
  await expect(page.locator('#results-count')).toHaveText('8 results');
});

test('save and unsave a job', async ({ page }) => {
  await page.goto('/');
  const firstCard = page.locator('#jobs .job-card').first();
  const saveBtn = firstCard.locator('.btn-save');
  await expect(saveBtn).not.toHaveClass(/saved/);
  await saveBtn.click();
  await expect(saveBtn).toHaveClass(/saved/, { timeout: 5000 });
  // Saved job appears in sidebar
  await expect(page.locator('#saved-list .saved-item')).toHaveCount(1);
  await expect(page.locator('#saved-count')).toHaveText('1');
  // Unsave from saved list
  await page.locator('#saved-list .btn-remove-saved').click();
  await expect(page.locator('#saved-list .saved-item')).toHaveCount(0);
  await expect(page.locator('#saved-count')).toHaveText('0');
  await expect(page.locator('#saved-empty')).toBeVisible();
});

test('saved jobs persist across refresh', async ({ page }) => {
  await page.goto('/');
  await page.locator('#jobs .job-card').first().locator('.btn-save').click();
  await expect(page.locator('#saved-count')).toHaveText('1');
  await page.reload();
  await expect(page.locator('#saved-list .saved-item')).toHaveCount(1);
  await expect(page.locator('#saved-count')).toHaveText('1');
});

test('empty state when no jobs match', async ({ page }) => {
  await page.goto('/');
  await page.locator('#search').fill('nonexistentjobxyz');
  await page.waitForTimeout(200);
  await expect(page.locator('#jobs .empty')).toBeVisible();
});

test('active filter chips appear when filters applied', async ({ page }) => {
  await page.goto('/');
  await page.locator('#search').fill('finance');
  await page.waitForTimeout(200);
  // Active filter chip should appear
  await expect(page.locator('.filter-chip')).toHaveCount(1);
  // Remove the chip
  await page.locator('.filter-chip-remove').click();
  await expect(page.locator('#jobs .job-card')).toHaveCount(8);
  await expect(page.locator('.filter-chip')).toHaveCount(0);
});

test('multiple filters combine correctly', async ({ page }) => {
  await page.goto('/');
  await page.selectOption('#filter-arrangement', 'remote');
  await page.selectOption('#filter-type', 'internship');
  await expect(page.locator('#jobs .job-card')).toHaveCount(4);
  await expect(page.locator('.filter-chip')).toHaveCount(2);
});

test('mobile sidebar drawer toggle', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto('/');
  await page.locator('#menu-toggle').click();
  await expect(page.locator('#sidebar')).toHaveClass(/open/);
  await page.click('#overlay', { position: { x: 300, y: 100 } });
  await expect(page.locator('#sidebar')).not.toHaveClass(/open/);
});

test('save button shows saved state icon after save', async ({ page }) => {
  await page.goto('/');
  const firstCard = page.locator('#jobs .job-card').first();
  const saveBtn = firstCard.locator('.btn-save');
  await saveBtn.click();
  await expect(saveBtn).toHaveClass(/saved/, { timeout: 5000 });
});

test('save button reverts to unsaved after unsave from sidebar', async ({ page }) => {
  await page.goto('/');
  const firstCard = page.locator('#jobs .job-card').first();
  const saveBtn = firstCard.locator('.btn-save');
  await saveBtn.click();
  await expect(saveBtn).toHaveClass(/saved/);
  // Unsave from sidebar
  await page.locator('#saved-list .btn-remove-saved').click();
  await expect(saveBtn).not.toHaveClass(/saved/);
});
