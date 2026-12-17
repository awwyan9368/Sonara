import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests against a production build, in the locally installed Chrome
 * (no browser download). Run with `npm run test:e2e`.
 */
const PORT = 3100;

export default defineConfig({
  testDir: 'tests/e2e',
  // Inside .next (already ignored by git) so results never show up as untracked files.
  outputDir: '.next/e2e-results',
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: [['list']],
  globalSetup: './tests/e2e/global-setup.ts',
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    channel: 'chrome',
    headless: true,
    viewport: { width: 1280, height: 800 },
    launchOptions: {
      // Synesthesia plays a test file without a click; WebGL via the software renderer.
      args: ['--autoplay-policy=no-user-gesture-required', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    },
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chrome', use: { ...devices['Desktop Chrome'], channel: 'chrome' } }],
  webServer: {
    command: `npx next build && npx next start -p ${PORT} -H 127.0.0.1`,
    url: `http://127.0.0.1:${PORT}`,
    timeout: 300_000,
    reuseExistingServer: false,
    env: { NEXT_DIST_DIR: '.next/e2e-build' },
  },
});
