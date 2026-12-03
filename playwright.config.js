import { defineConfig } from '@playwright/test';
import { PORT } from './e2e/settings.js';

export default defineConfig({
  testDir: './e2e',
  testMatch: '*.e2e.js',
  outputDir: 'data/e2e-results',
  workers: 1, // one server, one database
  forbidOnly: !!process.env.CI,
  use: {
    baseURL: `http://localhost:${PORT}`,
    channel: 'chrome', // the installed Chrome, so nothing needs downloading
    locale: 'en-GB',
    trace: 'retain-on-failure',
  },
  webServer: { command: 'node e2e/server.js', url: `http://localhost:${PORT}`, reuseExistingServer: false },
});
