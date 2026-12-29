import { getStripeDonationConfig } from "./payment-config";

export function getStripeRuntimeConfig() {
  const secretKey = process.env.STRIPE_SECRET_KEY;

  return {
    ...getStripeDonationConfig(),
    secretKey,
    configured: Boolean(secretKey),
    webhookSecret: process.env.STRIPE_WEBHOOK_SECRET,
    customerPortalUrl: process.env.STRIPE_CUSTOMER_PORTAL_URL,
    apiBase: process.env.STRIPE_API_BASE,
  };
}

export type StripeRuntimeConfig = ReturnType<typeof getStripeRuntimeConfig>;
