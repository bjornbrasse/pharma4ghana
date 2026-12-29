"use node";

import { internalAction } from "./_generated/server";
import { v } from "convex/values";
import { getStripeClient, getStripeConfig } from "./lib/stripe";

export const syncCustomer = internalAction({
  args: {
    customerId: v.string(),
  },

  handler: async (_, { customerId }) => {
    // External Stripe API call
    const customer = await getStripeClient(getStripeConfig()).customers.retrieve(customerId, {
      // expand: ["customer", "subscription"],
    });

    if (!customer) {
      throw new Error("Missing customer");
    }

    return customer;
  },
});

export const processCheckout = internalAction({
  args: {
    sessionId: v.string(),
  },

  handler: async (_, { sessionId }) => {
    // External Stripe API call
    const session = await getStripeClient(getStripeConfig()).checkout.sessions.retrieve(sessionId, {
      expand: ["customer", "subscription"],
    });

    // Extract donor details
    const email = session.customer_details?.email;
    // const name = session.customer_details?.name;

    if (!email) {
      throw new Error("Missing donor email");
    }

    // Save to Convex
    // await ctx.runMutation(internal.donations.saveCheckout, {
    //   sessionId: session.id,
    //   email,
    //   name: name ?? undefined,
    //   customerId: typeof session.customer === "string" ? session.customer : session.customer?.id,
    //   amount: session.amount_total ?? 0,
    //   currency: session.currency ?? "eur",
    // });
  },
});
