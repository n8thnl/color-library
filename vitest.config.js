// Unit tests: run in headless Chromium (real canvas, IndexedDB, Blob streams), with coverage of src/.
import { defineConfig } from 'vitest/config';
import { playwright } from '@vitest/browser-playwright';

export default defineConfig({
  test: {
    include: ['test/**/*.test.js'],
    // each file gets its own page; they share the origin's storage, so they run one at a time
    fileParallelism: false,
    browser: {
      enabled: true, headless: true, provider: playwright(), instances: [{ browser: 'chromium' }],
      viewport: { width: 1280, height: 800 }, screenshotFailures: false,
    },
    coverage: {
      provider: 'v8',
      include: ['src/**/*.js'],
      reporter: ['text', 'html'],
      thresholds: { 100: true },
    },
  },
});
