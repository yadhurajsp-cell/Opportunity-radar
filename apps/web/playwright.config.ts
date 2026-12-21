import { defineConfig, devices } from "@playwright/test";

// End-to-end tests run against a production build on port 3100.
// Set PLAYWRIGHT_CHROME_PATH to use an installed Chrome instead of Playwright's download.
const chromePath = process.env.PLAYWRIGHT_CHROME_PATH;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  retries: 0,
  use: {
    baseURL: "http://localhost:3100",
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"], ...(chromePath ? { launchOptions: { executablePath: chromePath } } : {}) },
    },
    {
      name: "mobile",
      use: { ...devices["Pixel 7"], ...(chromePath ? { launchOptions: { executablePath: chromePath } } : {}) },
    },
  ],
  webServer: {
    command: "pnpm start --port 3100",
    url: "http://localhost:3100",
    reuseExistingServer: false,
    timeout: 60_000,
    env: { BETTER_AUTH_URL: "http://localhost:3100", AUTH_SIGNUP_LIMIT_PER_MINUTE: "200" },
  },
});
