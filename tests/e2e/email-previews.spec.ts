import { expect, test } from "@playwright/test";
import { emailPreviewTemplates, renderEmailPreview } from "../../src/lib/email-previews";

for (const locale of ["en", "nl"] as const) {
  test(`previews every email template with shared branding (${locale})`, async () => {
    for (const template of emailPreviewTemplates) {
      const preview = await renderEmailPreview(template.id, locale);
      expect(preview.subject).toBeTruthy();
      expect(preview.html).toContain('src="https://pharma4ghana.com/images/Pharma4Ghana.png"');
      expect(preview.html).toContain("Stichting Pharma4Ghana");
      expect(preview.html).toContain("42195695");
      expect(preview.html).toContain("8701.31.448");
      expect(preview.html).toContain("contact@pharma4ghana.com");
      if (template.id.startsWith("newsletter")) {
        expect(preview.html).toContain("/api/newsletter/unsubscribe?token=preview");
      }
    }
  });
}

test("the Emails administration route requires sign-in", async ({ page }) => {
  await page.goto("/admin/emails");
  await expect(page).toHaveURL(/\/admin\/sign-in$/);
  await expect(page.getByRole("heading", { name: "Emails", exact: true })).toHaveCount(0);
});

test("admins can select read-only email previews without sending or editing", async ({
  page,
  context,
  baseURL,
}) => {
  if (!baseURL) {
    throw new Error("Missing test base URL.");
  }
  await context.addCookies([{ name: "playwright_admin", value: "session", url: baseURL }]);
  await page.goto("/admin/emails");
  await expect(page.getByRole("heading", { name: "Emails", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Email previews", exact: true })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(page.getByLabel("Email template")).toHaveValue("newsletter-welcome");
  await expect(page.getByLabel("Language")).toHaveValue("nl");
  await expect(page.locator("form")).toHaveAttribute("method", "get");
  await expect(page.locator("iframe")).toHaveAttribute("sandbox", "");
  const preview = page.frameLocator('iframe[title="Email preview"]');
  await expect(
    preview.getByRole("heading", { name: "Welkom Alex bij Pharma4Ghana!" }),
  ).toBeVisible();
  await expect(preview.getByRole("img", { name: "Pharma4Ghana", exact: true })).toHaveAttribute(
    "src",
    "https://pharma4ghana.com/images/Pharma4Ghana.png",
  );
  await expect(preview.getByText(/42195695/)).toBeVisible();
  await page.getByLabel("Email template").selectOption("donation-once");
  await page.getByLabel("Language").selectOption("en");
  await page.getByRole("button", { name: "View preview", exact: true }).click();
  await expect(page).toHaveURL(/template=donation-once&locale=en$/);
  await expect(page.getByLabel("Email template")).toHaveValue("donation-once");
  await expect(
    preview.getByRole("heading", { name: "Your support makes education possible." }),
  ).toBeVisible();
  await expect(preview.getByText("Dear Alex,", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /send|save|edit/i })).toHaveCount(0);
});
