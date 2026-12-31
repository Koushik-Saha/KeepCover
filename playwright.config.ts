import { defineConfig, devices } from "@playwright/test";

const port = process.env.E2E_PORT || "3100";

/**
 * End-to-end tests: `npm run test:e2e` (after `npm run build`).
 * Needs E2E_DATABASE_URL pointing at an empty test database.
 * PW_CHANNEL=chrome uses your installed Chrome instead of `npx playwright install chromium`.
 */
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1, // one shared, seeded database
  retries: process.env.CI ? 1 : 0,
  timeout: 90_000,
  reporter: [["list"]],
  use: {
    baseURL: `http://localhost:${port}`,
    ...devices["Pixel 7"],
    channel: process.env.PW_CHANNEL || undefined,
    locale: "en-US",
    trace: "retain-on-failure",
  },
  webServer: {
    command: "node scripts/e2e-server.mjs",
    url: `http://localhost:${port}/api/health`,
    reuseExistingServer: false,
    timeout: 180_000,
    stdout: "ignore",
    stderr: "pipe",
  },
});
