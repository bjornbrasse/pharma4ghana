import { expect, test, type Page } from "@playwright/test";
import { donationProducts, type DonationPurpose } from "../../src/lib/donation-options";
import { stripeProducts } from "../../src/lib/stripe-products";
import { donationPages } from "../donation-ctas";
import { extractReceiptPdfText } from "../fixtures/receipt-pdf";

const monthlyAmounts = Object.values(stripeProducts.test.monthly.prices).map(
  (price) => price.amount / 100,
);

const donorDetails = {
  donorName: "Test Donor",
  donorSalutation: "other",
  donorEmail: "donor@example.com",
  confirmEmail: "donor@example.com",
  newsletterOptIn: true,
};

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
});

test("keeps Stripe credentials out of donation-page HTML, RSC, and browser scripts", async ({
  page,
  request,
}) => {
  const response = await page.goto("/en/donate");
  expect(response?.ok()).toBe(true);
  if (!response) {
    throw new Error("The donation page did not respond.");
  }
  const rscResponse = await request.get("/en/donate", { headers: { RSC: "1" } });
  expect(rscResponse.ok()).toBe(true);
  expect(rscResponse.headers()["content-type"]).toContain("text/x-component");
  const scripts = await page
    .locator('script[src^="/_next/static/"]')
    .evaluateAll((elements) =>
      elements
        .map((element) => element.getAttribute("src"))
        .filter((src): src is string => src !== null),
    );
  expect(scripts.length).toBeGreaterThan(0);
  const payloads = await Promise.all([
    response.text(),
    rscResponse.text(),
    ...scripts.map(async (src) => {
      const script = await request.get(src);
      expect(script.ok()).toBe(true);
      return script.text();
    }),
  ]);
  for (const payload of payloads) {
    expect(payload).not.toContain("sk_test_playwright");
    expect(payload).not.toContain("whsec_playwright_config");
    for (const environment of Object.values(stripeProducts)) {
      expect(payload).not.toContain(environment.single.productId);
      expect(payload).not.toContain(environment.monthly.productId);
      for (const price of [
        ...Object.values(environment.single.prices),
        ...Object.values(environment.monthly.prices),
      ]) {
        expect(payload).not.toContain(price.priceId);
      }
    }
  }
});

async function selectPreset(page: Page, amount: number) {
  const monthly = page.getByRole("button", { name: /Monthly support/ });
  if (
    (await monthly.count()) > 0 &&
    (await monthly.getAttribute("aria-pressed")) === "false" &&
    (await page.getByRole("button", { name: /One-time donation/ }).getAttribute("aria-pressed")) ===
      "false"
  ) {
    await monthly.click();
  }
  await page.locator(`input[name="donation-amount"][value="${amount}"]`).locator("..").click();
}

async function completeCheckout(page: Page) {
  await page.goto("/en/donate");
  const monthlyEnabled = (await page.getByRole("button", { name: /Monthly support/ }).count()) > 0;
  await selectPreset(page, 25);
  await page
    .getByRole("button", {
      name: monthlyEnabled ? "Continue with € 25 per month" : "Continue with a € 25 donation",
    })
    .click();
  const dialog = page.getByRole("dialog", { name: "Continue to secure checkout" });
  await dialog.getByLabel("Full name").fill("Test Donor");
  await dialog.getByLabel("Email address", { exact: true }).fill("donor@example.com");
  await dialog.getByLabel("Confirm email address").fill("donor@example.com");
  const popup = page.waitForEvent("popup");
  await dialog.getByRole("button", { name: "Continue securely with Stripe" }).click();

  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/\/en\/donate$/);
  page = await popup;
  await expect(page).toHaveURL(/\/en\/donate\/success\?session_id=cs_test_paid$/, {
    timeout: 20_000,
  });
  expect(await page.evaluate(() => window.opener === null)).toBe(true);
  await expect(page.getByRole("heading", { level: 2, name: "Donation receipt" })).toBeVisible();
  await expect(page.getByText("€20.00")).toBeVisible();
  await expect(page.getByText("Test Donor")).toBeVisible();
  await expect(page.getByRole("article").getByText("42195695", { exact: true })).toBeVisible();
  await expect(page.getByRole("article").getByText("8701.31.448", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("article").getByRole("img", { name: "Pharma4Ghana", exact: true }),
  ).toHaveAttribute("src", /Pharma4Ghana\.png/);
  await expect(page.getByText("Pharma4Ghana - supporting pharmacy education")).toBeVisible();
  return page;
}

test("does not show the unavailable notice when donations are available", async ({ page }) => {
  for (const { path, ctas } of donationPages) {
    await page.goto(path);

    for (const { name, count } of ctas) {
      await expect(page.getByRole("link", { name, exact: true })).toHaveCount(count);
    }

    await expect(page.getByText("Donations temporarily unavailable")).toHaveCount(0);
  }
});

test.describe("donation checkout", () => {
  test("closes the donor dialog only after one-time checkout opens successfully", async ({
    page,
  }) => {
    let releaseCheckout: () => void = () => {};
    const checkoutReady = new Promise<void>((resolve) => {
      releaseCheckout = resolve;
    });
    await page.route("**/api/donations/checkout", async (route) => {
      await checkoutReady;
      await route.fulfill({
        status: 200,
        json: { url: `${new URL(route.request().url()).origin}/en/donate?status=cancel` },
      });
    });
    await page.goto("/en/donate");
    await page.getByRole("button", { name: /One-time donation/ }).click();
    await selectPreset(page, 25);
    await page.getByRole("button", { name: "Continue with a € 25 donation" }).click();
    const dialog = page.getByRole("dialog", { name: "Continue to secure checkout" });
    await dialog.getByLabel("Full name").fill(donorDetails.donorName);
    await dialog.getByLabel("Email address", { exact: true }).fill(donorDetails.donorEmail);
    await dialog.getByLabel("Confirm email address").fill(donorDetails.confirmEmail);
    const popup = page.waitForEvent("popup");
    await dialog.getByRole("button", { name: "Continue securely with Stripe" }).click();
    const checkoutTab = await popup;
    await expect(dialog).toBeVisible();
    releaseCheckout();
    await expect(checkoutTab).toHaveURL(/\/en\/donate\?status=cancel$/);
    await expect(dialog).toBeHidden();
    await expect(page).toHaveURL(/\/en\/donate$/);
  });

  test("reports blocked checkout tabs without requesting a session", async ({ page }) => {
    await page.addInitScript(() => {
      window.open = () => null;
    });
    let requested = false;
    await page.route("**/api/donations/checkout", async (route) => {
      requested = true;
      await route.abort();
    });
    await page.goto("/en/donate");
    await selectPreset(page, 25);
    await page.getByRole("button", { name: "Continue with € 25 per month" }).click();
    const dialog = page.getByRole("dialog", { name: "Continue to secure checkout" });
    await dialog.getByLabel("Full name").fill("Test Donor");
    await dialog.getByLabel("Email address", { exact: true }).fill("donor@example.com");
    await dialog.getByLabel("Confirm email address").fill("donor@example.com");
    await dialog.getByRole("button", { name: "Continue securely with Stripe" }).click();
    await expect(dialog.getByRole("alert")).toHaveText(
      "Allow new tabs in your browser, then try again to continue to payment.",
    );
    expect(requested).toBe(false);
  });

  test("closes the blank tab and reports checkout failures", async ({ page }) => {
    await page.route("**/api/donations/checkout", (route) =>
      route.fulfill({ status: 500, json: { error: "Checkout failed" } }),
    );
    await page.goto("/en/donate");
    await selectPreset(page, 25);
    await page.getByRole("button", { name: "Continue with € 25 per month" }).click();
    const dialog = page.getByRole("dialog", { name: "Continue to secure checkout" });
    await dialog.getByLabel("Full name").fill("Test Donor");
    await dialog.getByLabel("Email address", { exact: true }).fill("donor@example.com");
    await dialog.getByLabel("Confirm email address").fill("donor@example.com");
    const popup = page.waitForEvent("popup");
    await dialog.getByRole("button", { name: "Continue securely with Stripe" }).click();
    const checkoutTab = await popup;
    await expect.poll(() => checkoutTab.isClosed()).toBe(true);
    await expect(dialog.getByRole("alert")).toHaveText(
      "We couldn't start the checkout. Please try again.",
    );
    await expect(page).toHaveURL(/\/en\/donate$/);
  });

  test("collects donor details and sends newsletter consent to checkout", async ({ page }) => {
    let checkoutPayload: Record<string, unknown> | undefined;
    await page.route("**/api/donations/checkout", async (route) => {
      checkoutPayload = route.request().postDataJSON() as Record<string, unknown>;
      await route.fulfill({
        status: 200,
        json: { url: `${new URL(route.request().url()).origin}/en/donate?status=cancel` },
      });
    });
    await page.goto("/en/donate");
    await selectPreset(page, 25);
    await page.getByRole("button", { name: "Continue with € 25 per month" }).click();

    const dialog = page.getByRole("dialog", { name: "Continue to secure checkout" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel("Keep me informed about Pharma4Ghana")).toBeChecked();
    await expect(dialog.getByText("Billing address", { exact: true })).toHaveCount(0);
    expect(
      await dialog
        .locator("input, select")
        .evaluateAll((fields) =>
          fields.slice(0, 2).map((field) => field.getAttribute("autocomplete")),
        ),
    ).toEqual(["name", "honorific-prefix"]);
    await expect(
      dialog.locator(
        'input[autocomplete^="address"], input[autocomplete="postal-code"], input[autocomplete="country"]',
      ),
    ).toHaveCount(0);
    await dialog.getByLabel("Full name").fill("  Test Donor  ");
    await dialog.getByLabel("Salutation").selectOption("mr");
    await dialog.getByLabel("Email address", { exact: true }).fill("Donor@Example.com");
    await dialog.getByLabel("Confirm email address").fill("donor@example.com");
    const popup = page.waitForEvent("popup");
    await dialog.getByRole("button", { name: "Continue securely with Stripe" }).click();
    await popup;

    await expect
      .poll(() => checkoutPayload)
      .toMatchObject({
        amount: 25,
        frequency: "monthly",
        purpose: "computer",
        donorName: "Test Donor",
        donorSalutation: "mr",
        donorEmail: "donor@example.com",
        confirmEmail: "donor@example.com",
        newsletterOptIn: true,
      });
    expect(checkoutPayload).not.toHaveProperty("donorAddress");
  });

  test("allows donating without subscribing to the newsletter", async ({ page }) => {
    let checkoutPayload: Record<string, unknown> | undefined;
    await page.route("**/api/donations/checkout", async (route) => {
      checkoutPayload = route.request().postDataJSON() as Record<string, unknown>;
      await route.fulfill({
        status: 200,
        json: { url: `${new URL(route.request().url()).origin}/en/donate?status=cancel` },
      });
    });
    await page.goto("/en/donate");
    await selectPreset(page, 25);
    await page.getByRole("button", { name: "Continue with € 25 per month" }).click();
    const dialog = page.getByRole("dialog", { name: "Continue to secure checkout" });
    await dialog.getByLabel("Full name").fill(donorDetails.donorName);
    await dialog.getByLabel("Email address", { exact: true }).fill(donorDetails.donorEmail);
    await dialog.getByLabel("Confirm email address").fill(donorDetails.confirmEmail);
    await dialog.getByLabel("Keep me informed about Pharma4Ghana").uncheck();
    const popup = page.waitForEvent("popup");
    await dialog.getByRole("button", { name: "Continue securely with Stripe" }).click();
    await popup;
    await expect.poll(() => checkoutPayload?.newsletterOptIn).toBe(false);
  });

  test("pulses the continue button only for valid amounts and respects reduced motion", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto("/en/donate");
    await page.getByRole("button", { name: /One-time donation/ }).click();
    const submit = page.locator('button[type="submit"]');
    await expect(submit).toHaveCSS("animation-name", "none");
    await selectPreset(page, 25);
    await expect(submit).toHaveCSS("animation-name", "donation-pulse");
    await submit.hover({ force: true });
    await expect(submit).toHaveCSS("animation-name", "none");
    await page.getByText("Choose your own amount", { exact: true }).click();
    const custom = page.getByLabel("Custom donation amount");
    await expect(submit).toHaveCSS("animation-name", "none");
    await custom.fill("4");
    await expect(submit).toHaveCSS("animation-name", "none");
    await custom.fill("73");
    await expect(submit).toHaveCSS("animation-name", "donation-pulse");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(submit).toHaveCSS("animation-name", "none");
  });

  test("opens the donation route in development", async ({ page }) => {
    await page.goto("/en/donate");

    await expect(page).toHaveURL(/\/en\/donate$/);
    await expect(
      page.getByRole("heading", { level: 1, name: "A small gift, makes a brighter future." }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Select a donation amount" })).toBeDisabled();
    await selectPreset(page, 25);
    await expect(page.getByRole("button", { name: "Continue with € 25 per month" })).toBeEnabled();
  });

  test("uses €1 steps and rejects a custom amount outside the allowed range", async ({ page }) => {
    await page.goto("/en/donate");
    await page.getByRole("button", { name: /One-time donation/ }).click();
    await page.getByText("Choose your own amount", { exact: true }).click();
    const customAmount = page.getByLabel("Custom donation amount");

    await expect(customAmount).toHaveValue("");
    await expect(customAmount).toHaveAttribute("placeholder", "5 – 1,000");
    await customAmount.fill("5");
    await customAmount.press("ArrowUp");
    await expect(customAmount).toHaveValue("6");
    await customAmount.fill("4");
    await page.getByRole("button", { name: "Continue with a € 4 donation" }).click();

    await expect(page.getByText("Enter a whole amount between €5 and €1,000.")).toBeVisible();
    await expect(page).toHaveURL(/\/en\/donate$/);
  });

  test("switches between monthly and one-time donations", async ({ page }) => {
    await page.goto("/en/donate");
    await page.getByRole("button", { name: /One-time donation/ }).click();

    await expect(page.getByText("What can your donation provide?")).toBeVisible();
    await expect(page.getByRole("button", { name: "Select a donation amount" })).toBeVisible();
  });

  test("preselects monthly visibly without preselecting an amount and keeps the colorful cards visible", async ({
    page,
  }) => {
    await page.goto("/en/donate");
    const once = page.getByRole("button", { name: /One-time donation/ });
    const monthly = page.getByRole("button", { name: /Monthly support/ });
    await expect(once).toHaveAttribute("aria-pressed", "false");
    await expect(monthly).toHaveAttribute("aria-pressed", "true");
    await expect(monthly).toHaveCSS("color", "rgb(255, 255, 255)");
    expect(await once.evaluate((element) => element.getBoundingClientRect().x)).toBeLessThan(
      await monthly.evaluate((element) => element.getBoundingClientRect().x),
    );
    const highlight = page.getByTestId("donation-frequency-highlight");
    await expect(highlight).toHaveCSS("opacity", "1");
    await expect(highlight).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(page.locator('input[name="donation-amount"]:checked')).toHaveCount(0);
    for (const purpose of ["materials", "computer", "student"]) {
      const image = page.getByTestId(`donation-card-${purpose}`).locator("img");
      await image.scrollIntoViewIfNeeded();
      await expect
        .poll(() =>
          image.evaluate(
            (element) =>
              element instanceof HTMLImageElement && element.complete && element.naturalWidth > 0,
          ),
        )
        .toBe(true);
    }
    await page.getByTestId("donation-card-materials").click();
    await expect(
      page.getByRole("button", { name: "Continue with € 10 per month", exact: true }),
    ).toBeEnabled();
    await once.click();
    await expect(
      page.getByRole("button", { name: "Select a donation amount", exact: true }),
    ).toBeDisabled();
  });

  test("slides the same three picture cards right for monthly and back for one-time", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/en/donate");
    const once = page.getByRole("button", { name: /One-time donation/ });
    await once.click();
    await expect(once).toHaveAttribute("aria-pressed", "true");
    const cards = page.locator(
      '[data-testid="donation-card-materials"], [data-testid="donation-card-computer"], [data-testid="donation-card-student"]',
    );
    await expect
      .poll(() =>
        cards.evaluateAll((elements) =>
          elements.every((element) => element.getAnimations().length === 0),
        ),
      )
      .toBe(true);
    const before = await cards.evaluateAll((elements) =>
      elements.map((element, index) => {
        element.setAttribute("data-preserved-card", String(index));
        return element.getBoundingClientRect().x;
      }),
    );
    await page.getByRole("button", { name: /Monthly support/ }).click();
    await expect(page.getByTestId("donation-card-variable")).toHaveCount(0);
    await expect(page.getByTestId("donation-card-monthly-intro")).toBeVisible();
    expect(
      await cards.evaluateAll((elements) =>
        elements.map((element) => element.getAttribute("data-preserved-card")),
      ),
    ).toEqual(["0", "1", "2"]);
    expect(
      await cards.evaluateAll((elements) =>
        elements.every((element) => element.getAnimations().length > 0),
      ),
    ).toBe(true);
    await expect
      .poll(() =>
        cards.evaluateAll((elements) =>
          elements.every((element) => element.getAnimations().length === 0),
        ),
      )
      .toBe(true);
    const after = await cards.evaluateAll((elements) =>
      elements.map((element) => element.getBoundingClientRect().x),
    );
    for (const [index, x] of after.entries()) {
      expect(x).toBeGreaterThan(before[index] + 20);
    }
    expect(
      await page
        .getByTestId("donation-card-monthly-intro")
        .evaluate((element) => element.getBoundingClientRect().x),
    ).toBeLessThan(after[0]);
    await page.getByRole("button", { name: /One-time donation/ }).click();
    await expect
      .poll(() =>
        cards.evaluateAll((elements) =>
          elements.every((element) => element.getAnimations().length === 0),
        ),
      )
      .toBe(true);
    const restored = await cards.evaluateAll((elements) =>
      elements.map((element) => element.getBoundingClientRect().x),
    );
    for (const [index, x] of restored.entries()) {
      expect(x).toBeCloseTo(before[index], 0);
    }
    await expect(page.getByTestId("donation-card-variable")).toBeVisible();
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width: 390, height: 900 });
    await page.getByRole("button", { name: /Monthly support/ }).click();
    expect(
      await cards.evaluateAll((elements) =>
        elements.every((element) => element.getAnimations().length === 0),
      ),
    ).toBe(true);
    const sizes = await page.evaluate(() => ({
      width: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
    }));
    expect(sizes.scrollWidth).toBeLessThanOrEqual(sizes.width);
    expect(
      await page
        .getByTestId("donation-card-monthly-intro")
        .evaluate((element) => element.getBoundingClientRect().y),
    ).toBeLessThan(
      await page
        .getByTestId("donation-card-materials")
        .evaluate((element) => element.getBoundingClientRect().y),
    );
  });

  test("slides the frequency highlight right and back on desktop and mobile", async ({ page }) => {
    await page.goto("/en/donate");
    const monthly = page.getByRole("button", { name: /Monthly support/ });
    const once = page.getByRole("button", { name: /One-time donation/ });
    const highlight = page.getByTestId("donation-frequency-highlight");
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 900 });
      for (const button of [monthly, once, monthly]) {
        await button.hover();
        await expect(button).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
        await expect(button).toHaveCSS("border-top-width", "0px");
        await button.click();
        await expect(button).toHaveAttribute("aria-pressed", "true");
        await expect
          .poll(async () => {
            const buttonBox = await button.boundingBox();
            const highlightBox = await highlight.boundingBox();
            if (!buttonBox || !highlightBox) {
              return Number.POSITIVE_INFINITY;
            }
            return (
              Math.abs(buttonBox.x - highlightBox.x) +
              Math.abs(buttonBox.width - highlightBox.width)
            );
          })
          .toBeLessThan(2);
      }
    }
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(highlight).toHaveCSS("transition-property", "none");
  });

  test("allows leaving without downloading the receipt", async ({ page }) => {
    page = await completeCheckout(page);

    await page.getByRole("link", { name: "Back to home" }).click();

    await expect(page).toHaveURL(/\/en$/);
    await expect(
      page.getByRole("dialog", { name: "Download your receipt before leaving" }),
    ).toHaveCount(0);
  });
});

test.describe("receipt protection", () => {
  test("Convex fixture rejects invalid credentials and unknown functions", async ({ request }) => {
    for (const [path, syncSecret] of [
      ["contact:prepareDonationCheckout", "incorrect"],
      ["contact:unknownFunction", "playwright-convex-sync-secret"],
    ]) {
      const response = await request.post("http://127.0.0.1:4200/api/mutation", {
        data: {
          path,
          format: "convex_encoded_json",
          args: [
            {
              syncSecret,
              email: "fixture-check@example.com",
              name: "Test Donor",
              locale: "en",
              newsletterOptIn: false,
            },
          ],
        },
      });
      expect(response.status()).toBe(400);
    }
  });

  test("prepares the donor and requests newsletter signup through Convex", async ({
    request,
  }, testInfo) => {
    for (const newsletterOptIn of [true, false]) {
      const email = `checkout-${newsletterOptIn}-${testInfo.repeatEachIndex}-${testInfo.retry}@example.com`;
      const response = await request.post("/api/donations/checkout", {
        data: {
          amount: 50,
          frequency: "once",
          locale: "en",
          purpose: "computer",
          ...donorDetails,
          donorEmail: email,
          confirmEmail: email,
          newsletterOptIn,
        },
      });
      expect(response.status()).toBe(200);

      const callsResponse = await request.get(`http://127.0.0.1:4200/calls?email=${email}`);
      expect(callsResponse.status()).toBe(200);
      const calls = await callsResponse.json();
      expect(calls).toEqual([
        {
          path: "contact:prepareDonationCheckout",
          args: {
            email,
            name: donorDetails.donorName,
            salutation: donorDetails.donorSalutation,
            locale: "en",
            newsletterOptIn,
          },
        },
        ...(newsletterOptIn
          ? [
              {
                path: "newsletterSubscription:requestSubscription",
                args: {
                  email,
                  name: donorDetails.donorName,
                  locale: "en",
                  siteUrl: expect.any(String),
                },
              },
            ]
          : []),
      ]);
    }
  });

  test("does not render a receipt for an unpaid session", async ({ page }) => {
    const response = await page.goto("/en/donate/success?session_id=cs_test_unpaid");

    expect(response?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "Donation receipt" })).toHaveCount(0);
  });

  test("downloads a PDF only for a paid session", async ({ request }) => {
    const paidResponse = await request.get(
      "/api/donations/receipt?session_id=cs_test_paid&locale=en",
    );
    expect(paidResponse.status()).toBe(200);
    expect(paidResponse.headers()["content-type"]).toBe("application/pdf");
    const pdf = await paidResponse.body();
    expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
    expect(pdf.toString("latin1")).toContain("/Width 1254");
    expect(pdf.toString("latin1")).toContain("/Height 1254");
    const text = extractReceiptPdfText(pdf);
    expect(text).toContain("42195695");
    expect(text).toContain("8701.31.448");

    const unpaidResponse = await request.get(
      "/api/donations/receipt?session_id=cs_test_unpaid&locale=en",
    );
    expect(unpaidResponse.status()).toBe(409);
    await expect(unpaidResponse.json()).resolves.toEqual({
      error: "Donation payment is not complete",
    });
  });

  test("rejects invalid checkout amounts at the API boundary", async ({ request }) => {
    for (const amount of [4, 5.5, 1001]) {
      const response = await request.post("/api/donations/checkout", {
        data: { amount, frequency: "once", locale: "en", purpose: "custom", ...donorDetails },
      });

      expect(response.status()).toBe(400);
      await expect(response.json()).resolves.toEqual({
        error: "Invalid donation. Check your amount, name, salutation, and email address.",
      });
    }
  });

  test("requires valid donor details and matching email addresses", async ({ request }) => {
    for (const invalidDetails of [
      { donorName: "" },
      { donorSalutation: "unknown" },
      { donorEmail: "invalid-email", confirmEmail: "invalid-email" },
      { confirmEmail: "someone-else@example.com" },
      { newsletterOptIn: "true" },
    ]) {
      const response = await request.post("/api/donations/checkout", {
        data: {
          amount: 50,
          frequency: "once",
          locale: "en",
          purpose: "computer",
          ...donorDetails,
          ...invalidDetails,
        },
      });
      expect(response.status()).toBe(400);
    }
  });

  test("accepts the €50 card and its displayed purpose for each frequency", async ({
    page,
    request,
  }) => {
    await page.goto("/en/donate");
    const monthlyEnabled =
      (await page.getByRole("button", { name: /Monthly support/ }).count()) > 0;
    const frequencies = monthlyEnabled ? (["monthly", "once"] as const) : (["once"] as const);

    for (const frequency of frequencies) {
      await page.goto("/en/donate");

      if (frequency === "once" && monthlyEnabled) {
        await page.getByRole("button", { name: /One-time donation/ }).click();
      }

      await selectPreset(page, 50);
      const checkoutResponse = page.waitForResponse(
        (response) =>
          response.url().endsWith("/api/donations/checkout") &&
          response.request().method() === "POST",
      );

      await page
        .getByRole("button", {
          name:
            frequency === "monthly"
              ? "Continue with € 50 per month"
              : "Continue with a € 50 donation",
        })
        .click();

      const dialog = page.getByRole("dialog", { name: "Continue to secure checkout" });
      await dialog.getByLabel("Full name").fill(donorDetails.donorName);
      await dialog.getByLabel("Email address", { exact: true }).fill(donorDetails.donorEmail);
      await dialog.getByLabel("Confirm email address").fill(donorDetails.confirmEmail);
      await dialog.getByRole("button", { name: "Continue securely with Stripe" }).click();

      expect((await checkoutResponse).status()).toBe(200);
      const fixtureResponse = await request.get("http://127.0.0.1:4100/checkout-request");
      expect(fixtureResponse.ok()).toBe(true);
      const checkout = await fixtureResponse.json();
      expect(checkout["metadata[purpose]"]).toBe(frequency === "monthly" ? "student" : "computer");
    }
  });

  test("rejects a manipulated fixed donation amount", async ({ request }) => {
    const response = await request.post("/api/donations/checkout", {
      data: {
        amount: 999,
        frequency: "monthly",
        locale: "en",
        purpose: "materials",
        ...donorDetails,
      },
    });

    expect(response.status()).toBe(400);
  });

  test("uses fixed prices and variable amounts on the configured single/monthly products", async ({
    page,
    request,
  }) => {
    await page.goto("/en/donate");
    const monthlyEnabled =
      (await page.getByRole("button", { name: /Monthly support/ }).count()) > 0;
    const frequencies = monthlyEnabled ? (["monthly", "once"] as const) : (["once"] as const);

    const options: Array<{
      purpose: DonationPurpose;
      amount: number;
      fixedAmount: number | null;
      frequency: "once" | "monthly";
    }> = [
      ...donationProducts.map(({ purpose, amount }) => ({
        purpose,
        amount: amount ?? 73,
        fixedAmount: amount,
        frequency: "once" as const,
      })),
      { purpose: "custom", amount: 10, fixedAmount: null, frequency: "once" },
      ...monthlyAmounts.map((amount) => ({
        purpose: "custom" as const,
        amount,
        fixedAmount: amount,
        frequency: "monthly" as const,
      })),
    ];
    for (const { purpose, amount, fixedAmount, frequency } of options) {
      if (!frequencies.some((available) => available === frequency)) {
        continue;
      }
      const response = await request.post("/api/donations/checkout", {
        data: { purpose, amount, frequency, locale: "en", ...donorDetails },
      });
      expect(response.status()).toBe(200);
      const fixtureResponse = await request.get("http://127.0.0.1:4100/checkout-request");
      expect(fixtureResponse.status()).toBe(200);
      const checkout = await fixtureResponse.json();
      if (fixedAmount === null) {
        expect(checkout["line_items[0][price]"]).toBe("price_test_single_variable_amount");
        const created = await request.get("http://127.0.0.1:4100/price-request");
        expect(created.ok()).toBe(true);
        await expect(created.json()).resolves.toMatchObject({
          product: stripeProducts.test.single.productId,
          currency: "eur",
          unit_amount: String(amount * 100),
          "metadata[purpose]": "custom",
        });
      } else {
        expect(checkout["line_items[0][price]"]).toBe(
          frequency === "monthly"
            ? Object.values(stripeProducts.test.monthly.prices).find(
                (price) => price.amount === amount * 100,
              )?.priceId
            : Object.values(stripeProducts.test.single.prices).find(
                (price) => price.amount === amount * 100,
              )?.priceId,
        );
      }
      expect(Object.keys(checkout).some((key) => key.startsWith("line_items[0][price_data]"))).toBe(
        false,
      );
      expect(checkout["metadata[purpose]"]).toBe(purpose);
      expect(checkout.customer).toBe("cus_test_donor");
      expect(checkout.customer_email).toBeUndefined();
      expect(checkout.customer_creation).toBeUndefined();
      expect(checkout["customer_update[address]"]).toBe("auto");
      expect(checkout["name_collection[individual][enabled]"]).toBeUndefined();
      const customerResponse = await request.get("http://127.0.0.1:4100/customer-request");
      expect(customerResponse.status()).toBe(200);
      const customerRequest = await customerResponse.json();
      expect(customerRequest).toMatchObject({
        email: donorDetails.donorEmail,
        name: donorDetails.donorName,
        individual_name: donorDetails.donorName,
        "metadata[salutation]": donorDetails.donorSalutation,
      });
      expect(Object.keys(customerRequest).some((key) => key.startsWith("address["))).toBe(false);
      expect(checkout.billing_address_collection).toBe("required");
      expect(checkout["metadata[newsletter_opt_in]"]).toBe("true");
      if (frequency === "monthly") {
        expect(checkout["mode"]).toBe("subscription");
        expect(checkout["line_items[0][price_data][product_data][name]"]).toBeUndefined();
        expect(checkout["subscription_data[metadata][purpose]"]).toBe(purpose);
        expect(checkout["subscription_data[metadata][newsletter_opt_in]"]).toBe("true");
      } else {
        expect(checkout["mode"]).toBe("payment");
        expect(checkout["line_items[0][price_data][recurring][interval]"]).toBeUndefined();
        expect(checkout["payment_intent_data[metadata][source]"]).toBe("donation-page");
        expect(checkout["payment_intent_data[metadata][purpose]"]).toBe(purpose);
      }
    }
  });

  test("rejects a configured Stripe price with the wrong amount, product, currency, or frequency", async ({
    request,
  }) => {
    try {
      for (const overrides of [
        { unit_amount: 4000 },
        { product: "prod_wrong" },
        { currency: "usd" },
        { active: false },
        { type: "recurring", recurring: { interval: "month", interval_count: 1 } },
      ]) {
        const configured = await request.post("http://127.0.0.1:4100/price-overrides", {
          data: overrides,
        });
        expect(configured.ok()).toBe(true);
        const response = await request.post("/api/donations/checkout", {
          data: {
            amount: 100,
            frequency: "once",
            locale: "en",
            purpose: "student",
            ...donorDetails,
          },
        });
        expect(response.status()).toBe(500);
        await expect(response.json()).resolves.toEqual({
          error: "Unable to start Stripe checkout.",
        });
      }
      for (const overrides of [
        { type: "one_time", recurring: null },
        { recurring: { interval: "year", interval_count: 1 } },
        { recurring: { interval: "month", interval_count: 2 } },
      ]) {
        const configured = await request.post("http://127.0.0.1:4100/price-overrides", {
          data: overrides,
        });
        expect(configured.ok()).toBe(true);
        const response = await request.post("/api/donations/checkout", {
          data: {
            amount: 50,
            frequency: "monthly",
            locale: "en",
            purpose: "student",
            ...donorDetails,
          },
        });
        expect(response.status()).toBe(500);
        await expect(response.json()).resolves.toEqual({
          error: "Unable to start Stripe checkout.",
        });
      }
    } finally {
      const reset = await request.post("http://127.0.0.1:4100/price-overrides", { data: {} });
      expect(reset.ok()).toBe(true);
    }
  });

  test("accepts the €100 student option and rejects its old €50 amount", async ({
    page,
    request,
  }) => {
    await page.goto("/en/donate");
    await page.getByRole("button", { name: /One-time donation/ }).click();
    await page.getByText("Support a student", { exact: true }).click();
    await expect(
      page.getByRole("button", { name: "Continue with a € 100 donation", exact: true }),
    ).toBeVisible();
    const response = await request.post("/api/donations/checkout", {
      data: { amount: 50, frequency: "once", locale: "en", purpose: "student", ...donorDetails },
    });
    expect(response.status()).toBe(400);
  });

  test("offers four fixed monthly amounts and rejects variable monthly donations", async ({
    page,
    request,
  }) => {
    await page.goto("/en/donate");
    await page.getByRole("button", { name: /Monthly support/ }).click();
    await expect(page.getByText("Choose your own amount", { exact: true })).toHaveCount(0);
    await expect(page.getByRole("radio")).toHaveCount(4);
    const intro = page.getByTestId("donation-card-monthly-intro");
    await expect(intro.getByText("✓", { exact: true })).toHaveCount(0);
    await intro.click();
    await expect(intro.getByRole("radio")).toBeChecked();
    await expect(intro.getByText("✓", { exact: true })).toBeVisible();
    await expect(intro).toHaveCSS("scale", "1.025");
    const introStyle = await intro.evaluate((element) => {
      const style = getComputedStyle(element);
      return { scale: style.scale, shadow: style.boxShadow, border: style.borderColor };
    });
    const picture = page.getByTestId("donation-card-materials");
    await picture.click();
    await expect(picture).toHaveCSS("scale", "1.025");
    await expect(intro.getByText("✓", { exact: true })).toHaveCount(0);
    await expect(picture.getByText("✓", { exact: true })).toBeVisible();
    const pictureStyle = await picture.evaluate((element) => {
      const style = getComputedStyle(element);
      return { scale: style.scale, shadow: style.boxShadow, border: style.borderColor };
    });
    expect(introStyle).toEqual(pictureStyle);
    for (const amount of monthlyAmounts) {
      await selectPreset(page, amount);
      await expect(
        page.getByRole("button", { name: `Continue with € ${amount} per month`, exact: true }),
      ).toBeEnabled();
    }
    for (const amount of [6, 20, 73, 100, 1000]) {
      const response = await request.post("/api/donations/checkout", {
        data: { amount, frequency: "monthly", locale: "en", purpose: "custom", ...donorDetails },
      });
      expect(response.status()).toBe(400);
    }
    await selectPreset(page, 10);
    await page.getByRole("button", { name: /One-time donation/ }).click();
    await expect(
      page.getByRole("button", { name: "Select a donation amount", exact: true }),
    ).toBeDisabled();
    await page.getByText("Choose your own amount", { exact: true }).click();
    await page.getByLabel("Custom donation amount").fill("73");
    await page.getByRole("button", { name: /Monthly support/ }).click();
    await expect(
      page.getByRole("button", { name: "Select a donation amount", exact: true }),
    ).toBeDisabled();
  });
});
