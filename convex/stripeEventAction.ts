"use node";

import type Stripe from "stripe";
import { v } from "convex/values";
import type { StripeRuntimeConfig } from "../src/lib/stripe-runtime-config";
import { internal } from "./_generated/api";
import { internalAction, type ActionCtx } from "./_generated/server";
import { getStripeClient, getStripeConfig } from "./lib/stripe";

function getId(value: { id: string } | string | null) {
  return typeof value === "string" ? value : value?.id;
}

function getLocale(value: string | null | undefined) {
  return value === "nl" ? ("nl" as const) : ("en" as const);
}

function getAddress(address: Stripe.Address | null | undefined) {
  if (!address) {
    return undefined;
  }

  return {
    ...(address.line1 ? { line1: address.line1 } : {}),
    ...(address.line2 ? { line2: address.line2 } : {}),
    ...(address.city ? { city: address.city } : {}),
    ...(address.postal_code ? { postalCode: address.postal_code } : {}),
    ...(address.country ? { country: address.country } : {}),
  };
}

function getSubscriptionPurpose(subscription: Stripe.Subscription) {
  return (
    subscription.items.data[0]?.price.metadata.purpose ?? subscription.metadata.purpose ?? "custom"
  );
}

async function getCustomer(stripeCustomerId: string, config: StripeRuntimeConfig) {
  const customer = await getStripeClient(config).customers.retrieve(stripeCustomerId);

  if (customer.deleted || !customer.email) {
    throw new Error(`Stripe customer ${stripeCustomerId} has no usable email address.`);
  }

  return {
    email: customer.email,
    name: customer.name ?? undefined,
    address: getAddress(customer.address),
  };
}

async function getSubscription(stripeSubscriptionId: string, config: StripeRuntimeConfig) {
  return getStripeClient(config).subscriptions.retrieve(stripeSubscriptionId);
}

async function syncSubscription(
  ctx: ActionCtx,
  event: Stripe.Event,
  subscription: Stripe.Subscription,
  config: StripeRuntimeConfig,
) {
  if (subscription.metadata.source !== "donation-page") {
    console.info("Skipped non-donation subscription webhook.", {
      eventId: event.id,
      subscriptionId: subscription.id,
    });
    return;
  }

  const stripeCustomerId = getId(subscription.customer);
  if (!stripeCustomerId) {
    throw new Error(`Subscription ${subscription.id} has no Stripe customer.`);
  }

  const customer = await getCustomer(stripeCustomerId, config);
  const [item] = subscription.items.data;
  const price = item?.price;
  const quantity = item?.quantity ?? 1;

  if (
    subscription.items.data.length !== 1 ||
    !price ||
    price.unit_amount === null ||
    price.recurring?.interval !== "month" ||
    price.recurring.interval_count !== 1
  ) {
    throw new Error(`Subscription ${subscription.id} has an unsupported monthly donation price.`);
  }

  const stripeProductId = getId(price.product);
  if (!stripeProductId) {
    throw new Error(`Subscription ${subscription.id} has no Stripe product.`);
  }

  await ctx.runMutation(internal.contactSubscription.syncSubscription, {
    stripeEventId: event.id,
    stripeEventCreatedAt: event.created * 1000,
    ...customer,
    locale: getLocale(subscription.metadata.locale),
    stripeSubscriptionId: subscription.id,
    subscriptionStatus: subscription.status,
    cancelAtPeriodEnd: subscription.cancel_at_period_end,
    purpose: getSubscriptionPurpose(subscription),
    amount: price.unit_amount * quantity,
    currency: price.currency,
    stripePriceId: price.id,
    stripeProductId,
    quantity,
  });
}

async function processCheckoutSession(
  ctx: ActionCtx,
  event: Stripe.Event,
  session: Stripe.Checkout.Session,
  config: StripeRuntimeConfig,
) {
  if (session.metadata?.source !== "donation-page") {
    return;
  }

  const stripeCustomerId = getId(session.customer);
  if (!stripeCustomerId) {
    throw new Error(`Checkout Session ${session.id} has no Stripe customer.`);
  }

  if (session.mode === "subscription") {
    const stripeSubscriptionId = getId(session.subscription);
    if (!stripeSubscriptionId) {
      throw new Error(`Checkout Session ${session.id} has no subscription.`);
    }

    await syncSubscription(ctx, event, await getSubscription(stripeSubscriptionId, config), config);
    return;
  }

  if (session.mode !== "payment" || session.payment_status !== "paid") {
    return;
  }

  const email = session.customer_details?.email;
  const amount = session.amount_total;
  const currency = session.currency;

  if (!email || amount === null || !currency) {
    throw new Error(`Paid Checkout Session ${session.id} is missing payment details.`);
  }

  await ctx.runMutation(internal.donation.recordPaid, {
    stripeEventId: event.id,
    email,
    name: session.customer_details?.name ?? undefined,
    address: getAddress(session.customer_details?.address),
    locale: getLocale(session.metadata.locale),
    stripePaymentIntentId: getId(session.payment_intent),
    stripeCheckoutSessionId: session.id,
    purpose: session.metadata.purpose ?? "custom",
    frequency: "once",
    amount,
    currency,
    paidAt: event.created * 1000,
    testMode: !event.livemode,
  });
}

async function processPaidInvoice(
  ctx: ActionCtx,
  event: Stripe.Event,
  invoice: Stripe.Invoice,
  config: StripeRuntimeConfig,
) {
  if (invoice.amount_paid <= 0) {
    return;
  }

  const stripeCustomerId = getId(invoice.customer);
  const subscriptionId = getId(invoice.parent?.subscription_details?.subscription ?? null);
  if (!stripeCustomerId || !subscriptionId) {
    return;
  }

  const [customer, subscription, expandedInvoice] = await Promise.all([
    getCustomer(stripeCustomerId, config),
    getSubscription(subscriptionId, config),
    getStripeClient(config).invoices.retrieve(invoice.id, {
      expand: ["payments.data.payment.payment_intent"],
    }),
  ]);

  if (subscription.metadata.source !== "donation-page") {
    return;
  }

  const invoicePayment = expandedInvoice.payments?.data.find(
    (payment) => payment.status === "paid",
  );
  const paymentIntentId = getId(invoicePayment?.payment.payment_intent ?? null);

  await syncSubscription(ctx, event, subscription, config);
  await ctx.runMutation(internal.donation.recordPaid, {
    stripeEventId: event.id,
    ...customer,
    locale: getLocale(subscription.metadata.locale),
    stripePaymentIntentId: paymentIntentId,
    stripeInvoiceId: invoice.id,
    purpose: getSubscriptionPurpose(subscription),
    frequency: "monthly",
    amount: invoice.amount_paid,
    currency: invoice.currency,
    paidAt: (invoice.status_transitions.paid_at ?? event.created) * 1000,
    testMode: !event.livemode,
  });
}

async function processRefund(ctx: ActionCtx, refund: Stripe.Refund, config: StripeRuntimeConfig) {
  if (refund.status !== "succeeded") {
    return;
  }

  const chargeId = getId(refund.charge);
  if (!chargeId) {
    return;
  }

  const charge = await getStripeClient(config).charges.retrieve(chargeId);
  const paymentIntentId = getId(charge.payment_intent);
  if (!paymentIntentId) {
    return;
  }

  await ctx.runMutation(internal.donation.recordRefund, {
    stripePaymentIntentId: paymentIntentId,
    refundedAmount: charge.amount_refunded,
  });
}

export const processEvent = internalAction({
  args: {
    eventId: v.string(),
    payload: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const alreadyProcessed = await ctx.runQuery(internal.stripeEvent.isProcessed, {
      eventId: args.eventId,
    });
    if (alreadyProcessed) {
      return null;
    }

    const event = JSON.parse(args.payload) as Stripe.Event;
    if (event.id !== args.eventId) {
      throw new Error("Stripe event ID does not match the verified event payload.");
    }
    const stripeConfig = getStripeConfig();

    switch (event.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded":
        await processCheckoutSession(ctx, event, event.data.object, stripeConfig);
        break;
      case "invoice.paid":
        await processPaidInvoice(ctx, event, event.data.object, stripeConfig);
        break;
      case "invoice.payment_failed": {
        const subscriptionId = getId(
          event.data.object.parent?.subscription_details?.subscription ?? null,
        );
        if (subscriptionId) {
          await syncSubscription(
            ctx,
            event,
            await getSubscription(subscriptionId, stripeConfig),
            stripeConfig,
          );
        }
        break;
      }
      case "customer.subscription.created":
      case "customer.subscription.updated":
        await syncSubscription(ctx, event, event.data.object, stripeConfig);
        break;
      case "customer.subscription.deleted":
        await syncSubscription(ctx, event, event.data.object, stripeConfig);
        break;
      case "refund.created":
        await processRefund(ctx, event.data.object, stripeConfig);
        break;
      default:
        break;
    }

    await ctx.runMutation(internal.stripeEvent.markProcessed, {
      eventId: event.id,
      eventType: event.type,
    });
    return null;
  },
});
