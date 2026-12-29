import { expect, test } from "@playwright/test";

const donorDetails = {
  donorName: "Test Donor",
  donorEmail: "donor@example.com",
  confirmEmail: "donor@example.com",
  newsletterOptIn: false,
};

test("offers one-time donations without exposing monthly checkout", async ({ page, request }) => {
  await page.goto("/en/donate");

  await expect(page.getByRole("button", { name: /Monthly support/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /One-time donation/ })).toHaveCount(0);
  await expect(page.getByText("What can your donation provide?")).toBeVisible();
  await expect(page.getByTestId("donation-card-variable")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Select a donation amount", exact: true }),
  ).toBeDisabled();

  const response = await request.post("/api/donations/checkout", {
    data: {
      amount: 10,
      frequency: "monthly",
      locale: "en",
      purpose: "materials",
      ...donorDetails,
    },
  });

  expect(response.status()).toBe(503);
  await expect(response.json()).resolves.toEqual({
    error: "Monthly donations are temporarily unavailable.",
  });
});
