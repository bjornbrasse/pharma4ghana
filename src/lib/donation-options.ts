export const donationProducts = [
  {
    purpose: "materials",
    amount: 25,
  },
  {
    purpose: "computer",
    amount: 50,
  },
  {
    purpose: "student",
    amount: 100,
  },
  {
    purpose: "custom",
    amount: null,
  },
] as const;

export type DonationPurpose = (typeof donationProducts)[number]["purpose"];

type DonationOptions = {
  [Product in (typeof donationProducts)[number] as Product["purpose"]]: Omit<Product, "purpose">;
};

export const donationOptions = Object.fromEntries(
  donationProducts.map(({ purpose, ...product }) => [purpose, product]),
) as DonationOptions;
