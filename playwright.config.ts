import { defineConfig, devices } from "@playwright/test";
import { stripeProducts } from "./src/lib/stripe-products";

const appPort = 3100;
const stripePort = 4100;
const convexPort = 4200;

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
      env: { STRIPE_FIXTURE_PRODUCTS: JSON.stringify(stripeProducts.test) },
      url: `http://127.0.0.1:${stripePort}/health`,
      reuseExistingServer: false,
    },
    {
      command: "node tests/fixtures/convex-api.mjs",
      url: `http://127.0.0.1:${convexPort}/health`,
      reuseExistingServer: false,
    },
    {
      command: `npm run dev:next -- --hostname 127.0.0.1 --port ${appPort}`,
      url: `http://127.0.0.1:${appPort}/en/donate`,
      reuseExistingServer: false,
      env: {
        NEXT_PUBLIC_CONVEX_SITE_URL: `http://127.0.0.1:${convexPort}`,
        NEXT_PUBLIC_DONATIONS_ENABLED: "true",
        NEXT_PUBLIC_MONTHLY_DONATIONS_ENABLED: "true",
        CONVEX_URL: `http://127.0.0.1:${convexPort}`,
        NEXT_PUBLIC_CONVEX_URL: `http://127.0.0.1:${convexPort}`,
        CONVEX_SYNC_SECRET: "playwright-convex-sync-secret",
        NEXT_DIST_DIR: ".next-playwright",
        STRIPE_SECRET_KEY: "sk_test_playwright",
        STRIPE_WEBHOOK_SECRET: "whsec_playwright_config",
        STRIPE_CUSTOMER_PORTAL_URL:
          "https://billing.stripe.com/p/login/test_eVqcN7aWnfZU0Ew8tPaR200",
        STRIPE_API_BASE: `http://127.0.0.1:${stripePort}`,
      },
    },
  ],
});
