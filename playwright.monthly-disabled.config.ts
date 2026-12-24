import { defineConfig, devices } from "@playwright/test";

const appPort = 3300;

export default defineConfig({
  testDir: "./tests/e2e-monthly-disabled",
  fullyParallel: false,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: `http://127.0.0.1:${appPort}`,
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium-monthly-disabled",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: `npm run dev:next -- --hostname 127.0.0.1 --port ${appPort}`,
    url: `http://127.0.0.1:${appPort}/en/donate`,
    reuseExistingServer: !process.env.CI,
    env: {
      NEXT_PUBLIC_CONVEX_URL:
        process.env.NEXT_PUBLIC_CONVEX_URL ?? "https://playwright.convex.cloud",
      NEXT_PUBLIC_CONVEX_SITE_URL:
        process.env.NEXT_PUBLIC_CONVEX_SITE_URL ?? "https://playwright.convex.site",
      CONVEX_SYNC_SECRET:
        process.env.CONVEX_SYNC_SECRET ?? "playwright-sync-secret",
      NEXT_DIST_DIR: ".next-playwright-monthly-disabled",
      NEXT_PUBLIC_DONATIONS_ENABLED: "true",
      NEXT_PUBLIC_MONTHLY_DONATIONS_ENABLED: "false",
      STRIPE_SECRET_KEY: "sk_test_playwright",
    },
  },
});
