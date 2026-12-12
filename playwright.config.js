// End-to-end tests: drive the built single-file app (dist/color-picker.html) in Chromium.
// APP_DIR serves another folder instead: APP_DIR=src runs them against the unbundled source.
import { defineConfig, devices } from '@playwright/test';

const port = 8766;
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: `http://localhost:${port}/`,
    viewport: { width: 1440, height: 900 },
    permissions: ['clipboard-read', 'clipboard-write'],
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } }],
  webServer: {
    command: `node scripts/serve.mjs ${process.env.APP_DIR || 'dist'} ${port}`,
    url: `http://localhost:${port}/`,
    reuseExistingServer: false,
  },
});
