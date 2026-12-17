import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { BACKUP_FILE, BAD_FILE, WAV_FILE } from './global-setup';

/** Open a section from the main navigation. */
async function go(page: Page, section: 'Explore' | 'TasteDNA' | 'Synesthesia' | 'Library' | 'Settings') {
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: section, exact: true }).click();
}

/** Import the fictional test library through the real Library UI. */
async function importLibrary(page: Page) {
  await go(page, 'Library');
  await page.locator('input[type="file"]').first().setInputFiles(BACKUP_FILE);
  await expect(page.getByRole('heading', { name: 'Review the import' })).toBeVisible();
  await page.getByRole('button', { name: 'Add to my library' }).click();
  await expect(page.getByText('Imported into your universe')).toBeVisible();
}

/** Accessibility scan: no serious or critical WCAG A/AA violations. */
async function expectAccessible(page: Page, exclude: string[] = []) {
  let builder = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']);
  for (const sel of exclude) builder = builder.exclude(sel);
  const { violations } = await builder.analyze();
  const serious = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(', ')}`)).toEqual([]);
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('opens without credentials and points to Spotify sign-in', async ({ page }) => {
  await expect(page.getByRole('heading', { name: 'Your music, as a universe' })).toBeVisible();
  await expectAccessible(page, ['canvas']);
  await page.getByRole('button', { name: 'Connect Spotify' }).click();
  await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
  await expect(page.getByText('/api/auth/spotify-callback')).toBeVisible();
});

test('imports a library, renders galaxies and finds an artist through search', async ({ page }) => {
  await importLibrary(page);
  await go(page, 'Explore');
  await expect(page.locator('canvas')).toHaveCount(1);
  // One galaxy label per taste cluster.
  await expect(page.locator('button.label-galaxy')).toHaveCount(7);

  await page.keyboard.press('/');
  await page.getByRole('combobox').fill('Vector Pul');
  await page.keyboard.press('Enter');
  const panel = page.getByRole('complementary', { name: 'Artist details' });
  await expect(panel.getByRole('heading', { name: 'Vector Pulse' })).toBeVisible();
  await expect(panel.getByRole('heading', { name: /Connections/ })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
});

test('TasteDNA measures the imported library and links back to the universe', async ({ page }) => {
  await importLibrary(page);
  await go(page, 'TasteDNA');
  await expect(page.getByText(/measured from its\s+37\s+artists/)).toBeVisible();
  await page.getByRole('navigation', { name: 'All clusters' }).getByRole('button').first().click();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Show in the universe' }).click();
  await expect(page.getByRole('button', { name: 'Back to the previous view' })).toBeVisible();
});

test('plans a Cosmic Journey along real links, saves it, and keeps it after reload', async ({ page }) => {
  await importLibrary(page);
  await go(page, 'Explore');
  await page.getByRole('button', { name: 'Journey' }).click();
  const panel = page.getByRole('complementary', { name: 'Cosmic Journey' });
  await panel.getByLabel('From').selectOption({ label: 'Vector Pulse' });
  await panel.getByText(/Reachable from Vector Pulse/).waitFor();
  await panel.locator('ul button').first().click();
  await expect(panel.getByText(/\d+ steps?$/)).toBeVisible();
  await panel.getByRole('button', { name: 'Save' }).click();
  await expect(panel.getByRole('button', { name: 'Saved' })).toBeVisible();

  await page.reload();
  await go(page, 'Library');
  await expect(page.getByRole('tab', { name: /Journeys\s*1/ })).toBeVisible();
  await page.getByRole('button', { name: 'Replay' }).click();
  await expect(page.getByRole('complementary', { name: 'Cosmic Journey' }).getByRole('button', { name: 'Saved' })).toBeVisible();
});

test('rejects a malformed import without changing anything', async ({ page }) => {
  await go(page, 'Library');
  await page.locator('input[type="file"]').first().setInputFiles(BAD_FILE);
  await expect(page.getByRole('alert').filter({ hasText: 'That file cannot be imported' })).toBeVisible();
  await expect(page.getByRole('tab', { name: /Artists\s*0/ })).toBeVisible();
});

test('Synesthesia plays a local file and hears its tempo', async ({ page }) => {
  await go(page, 'Synesthesia');
  await expect(page.getByRole('heading', { name: 'Synesthesia' })).toBeVisible();
  await page.locator('input[type="file"][accept="audio/*"]').setInputFiles(WAV_FILE);
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
  // Tempo needs a few seconds of beats.
  await page
    .waitForFunction(() => /1(19|20|21) bpm/.test(document.body.innerText), undefined, { timeout: 25_000 })
    .catch(async (e) => {
      console.log('READOUT', JSON.stringify(await page.evaluate(() => document.body.innerText.slice(-200))));
      throw e;
    });
  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  // Settings change the renderer and persist.
  await page.getByRole('button', { name: 'Visual settings' }).click();
  await page.getByRole('dialog', { name: 'Visual settings' }).getByRole('button', { name: /Ember/ }).click();
  await expect(page.getByRole('button', { name: /Ember/ })).toHaveAttribute('aria-pressed', 'true');
});

test('settings persist across a reload and list view replaces 3D', async ({ page }) => {
  await importLibrary(page);
  await go(page, 'Settings');
  await page.getByRole('switch', { name: 'Reduce motion' }).click();
  await page.getByRole('switch', { name: 'List view instead of 3D' }).click();
  await expectAccessible(page);
  await page.reload();
  await go(page, 'Settings');
  await expect(page.getByRole('switch', { name: 'Reduce motion' })).toHaveAttribute('aria-checked', 'true');
  await go(page, 'Explore');
  await expect(page.getByRole('heading', { name: 'Your universe, as lists' })).toBeVisible();
  await expect(page.locator('canvas')).toHaveCount(0);
  await expectAccessible(page);
});

test('exports a backup that can be read back', async ({ page }) => {
  await importLibrary(page);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export backup' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^sonara-backup-.*\.json$/);
  const text = await (await file.createReadStream()).toArray();
  const json = JSON.parse(Buffer.concat(text).toString('utf8'));
  expect(json.app).toBe('SONARA');
  expect(json.data.artists).toHaveLength(37);
});

test('phone layout uses a bottom tab bar without horizontal scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await importLibrary(page);
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  for (const section of ['TasteDNA', 'Library', 'Settings'] as const) {
    await go(page, section);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    expect(overflow, `${section} scrolls sideways`).toBe(false);
  }
});

test('the OAuth callback page escapes its parameters and the app sends security headers', async ({ request }) => {
  const res = await request.get('/api/auth/spotify-callback?error=%3Cimg%20src%3Dx%20onerror%3Dalert(1)%3E');
  const html = await res.text();
  expect(html).not.toContain('<img src=x');
  const home = await request.get('/');
  const h = home.headers();
  expect(h['content-security-policy']).toContain("frame-ancestors 'none'");
  expect(h['x-content-type-options']).toBe('nosniff');
  expect(h['permissions-policy']).toContain('microphone=()');
});
