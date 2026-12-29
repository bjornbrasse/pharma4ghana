import "server-only";

import Stripe from "stripe";
import type { StripeConfig } from "./stripe-config";
export { getStripeConfig } from "./stripe-config";

export function getStripeClient(config: StripeConfig) {
  const { secretKey, apiBase } = config;

  if (!secretKey) {
    throw new Error("Missing STRIPE_SECRET_KEY");
  }

  const apiUrl = apiBase ? new URL(apiBase) : null;

  return new Stripe(secretKey, {
    ...(apiUrl
      ? {
          host: apiUrl.hostname,
          port: apiUrl.port,
          protocol: apiUrl.protocol === "http:" ? ("http" as const) : ("https" as const),
        }
      : {}),
    maxNetworkRetries: apiUrl ? 0 : 1,
  });
}
