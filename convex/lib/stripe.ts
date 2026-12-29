"use node";

import Stripe from "stripe";
import type { StripeRuntimeConfig } from "../../src/lib/stripe-runtime-config";
export { getStripeRuntimeConfig as getStripeConfig } from "../../src/lib/stripe-runtime-config";

export function getStripeClient(config: StripeRuntimeConfig) {
  const { secretKey } = config;

  if (!secretKey) {
    throw new Error("Missing STRIPE_SECRET_KEY in the Convex deployment.");
  }

  return new Stripe(secretKey);
}
