import { defineConfig, devices } from "@playwright/test";

const appPort = 3100;
const stripePort = 4100;

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: `http://127.0.0.1:${appPort}`,
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: [
    {
      command: "node tests/fixtures/stripe-api.mjs",
      url: `http://127.0.0.1:${stripePort}/health`,
      reuseExistingServer: !process.env.CI,
    },
    {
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
        NEXT_PUBLIC_DONATIONS_ENABLED: "true",
        NEXT_PUBLIC_MONTHLY_DONATIONS_ENABLED: "true",
        NEXT_DIST_DIR: ".next-playwright",
        STRIPE_SECRET_KEY: "sk_test_playwright",
        STRIPE_CUSTOMER_PORTAL_URL:
          "https://billing.stripe.com/p/login/test_eVqcN7aWnfZU0Ew8tPaR200",
        STRIPE_API_BASE: `http://127.0.0.1:${stripePort}`,
      },
    },
  ],
});
