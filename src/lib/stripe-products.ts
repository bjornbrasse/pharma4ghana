import { getStripeRuntimeConfig } from "./stripe-runtime-config";

// The monthly test product and prices still need their Stripe sandbox IDs.
export const stripeProducts = {
  test: {
    single: {
      productId: "prod_VtkwIFg920os0I",
      prices: {
        25: { amount: 2500, priceId: "price_1UrxQPPd44qsDOr9Pb0Gw2Ku" },
        50: { amount: 5000, priceId: "price_1UrxQhPd44qsDOr9JKDZ2BSM" },
        100: { amount: 10000, priceId: "price_1UrxQpPd44qsDOr94arN9C99" },
        variable: { amount: null, priceId: "price_1Urxj1Pd44qsDOr9lNZnCC2A" },
      },
    },
    monthly: {
      productId: "prod_test_montly",
      prices: {
        5: { amount: 500, priceId: "price_test_monthly_5" },
        10: { amount: 1000, priceId: "price_test_monthly_10" },
        25: { amount: 2500, priceId: "price_test_monthly_25" },
        50: { amount: 5000, priceId: "price_test_monthly_50" },
      },
    },
  },
  production: {
    single: {
      productId: "prod_USwJyGLZGwELNX",
      prices: {
        25: { amount: 2500, priceId: "price_1Uq8T1PZpRxGG19vDe2o0F7O" },
        50: { amount: 5000, priceId: "price_1Uq8T2PZpRxGG19vXdKnU2m9" },
        100: { amount: 10000, priceId: "price_1Uq8T1PZpRxGG19vL4NivRl6" },
        variable: { amount: null, priceId: "price_1UrGcaPZpRxGG19vgauUXIXi" },
      },
    },
    monthly: {
      productId: "prod_VQ7q4uWIuTJeNR",
      prices: {
        5: { amount: 500, priceId: "price_1UrHJpPZpRxGG19vmRJ7T0Dm" },
        10: { amount: 1000, priceId: "price_1Uq8T1PZpRxGG19vEbzv7CLQ" },
        25: { amount: 2500, priceId: "price_1UrH3GPZpRxGG19vqAL29sDw" },
        50: { amount: 5000, priceId: "price_1UrH3SPZpRxGG19vDFV5RnrB" },
      },
    },
  },
} as const;

export function getStripeConfig() {
  const config = getStripeRuntimeConfig();
  const products =
    process.env.NODE_ENV === "production" ? stripeProducts.production : stripeProducts.test;

  return {
    ...config,
    donations: {
      single: { ...config.donations.single, ...products.single },
      ...(config.donations.monthly
        ? { monthly: { ...config.donations.monthly, ...products.monthly } }
        : {}),
    },
  };
}

export type StripeConfig = ReturnType<typeof getStripeConfig>;
export function getStripePublicConfig() {
  const { enabled, configured, currency, donations } = getStripeConfig();
  return {
    enabled,
    configured,
    currency,
    donations: {
      single: { frequency: donations.single.frequency },
      ...(donations.monthly
        ? {
            monthly: {
              frequency: donations.monthly.frequency,
              amounts: Object.values(donations.monthly.prices).map((price) => price.amount / 100),
            },
          }
        : {}),
    },
  };
}

export type StripePublicConfig = ReturnType<typeof getStripePublicConfig>;
