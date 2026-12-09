import { defineConfig, devices } from '@playwright/test'

/**
 * End-to-end tests against the production build (`vite preview`).
 * Run: npm run e2e   (CI: `npx playwright install --with-deps chromium` first)
 * Set PW_CHROMIUM to use an already-installed Chromium binary instead of Playwright's download.
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: 'http://localhost:4173/',
    viewport: { width: 1440, height: 900 },
    trace: 'retain-on-failure',
    actionTimeout: 10_000, // a click on something that never appears fails instead of hanging
    navigationTimeout: 20_000,
    launchOptions: process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {},
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } }],
  webServer: { command: 'npm run build && npx vite preview --port 4173 --strictPort', url: 'http://localhost:4173/', reuseExistingServer: !process.env.CI, timeout: 120_000 },
})
