import { expect, test } from "@playwright/test";
import { convexTest } from "convex-test";
import { v } from "convex/values";
import { api, internal } from "../../convex/_generated/api";
import * as serverModule from "../../convex/_generated/server";
import * as contactModule from "../../convex/contact";
import * as contactSubscriptionModule from "../../convex/contactSubscription";
import * as donationModule from "../../convex/donation";
import * as newsletterSubscriberModule from "../../convex/newsletterSubscriber";
import {
  renderAnnualDonationOverviewPdf,
  renderMonthlyDonationPdf,
  renderOneTimeDonationPdf,
  renderSuccessPageDonationPdf,
} from "../../convex/lib/email/donation_pdfs";
import { extractReceiptPdfText } from "../fixtures/receipt-pdf";
import schema from "../../convex/schema";
import { getStripeClient } from "../../convex/lib/stripe";
import {
  getStripeConfig,
  getStripePublicConfig,
  stripeProducts,
} from "../../src/lib/stripe-products";

const receiptEmails: string[] = [];
const notificationEmails: string[] = [];
const donationEmailArgs = {
  donationId: v.id("donation"),
  email: v.string(),
  name: v.optional(v.string()),
  locale: v.union(v.literal("en"), v.literal("nl")),
  frequency: v.union(v.literal("monthly"), v.literal("once")),
  amount: v.number(),
  currency: v.string(),
  paidAt: v.number(),
  paymentReference: v.string(),
  subscriptionReference: v.optional(v.string()),
  testMode: v.optional(v.boolean()),
};
const emailModule = {
  sendDonationReceipt: serverModule.internalAction({
    args: donationEmailArgs,
    returns: v.null(),
    handler: async (_ctx, args) => {
      receiptEmails.push(args.paymentReference);
      return null;
    },
  }),
  sendDonationNotification: serverModule.internalAction({
    args: donationEmailArgs,
    returns: v.null(),
    handler: async (_ctx, args) => {
      notificationEmails.push(args.paymentReference);
      return null;
    },
  }),
};

const modules = {
  "../../convex/_generated/server.ts": async () => serverModule,
  "../../convex/contact.ts": async () => contactModule,
  "../../convex/contactSubscription.ts": async () => contactSubscriptionModule,
  "../../convex/donation.ts": async () => donationModule,
  "../../convex/email.ts": async () => emailModule,
  "../../convex/newsletterSubscriber.ts": async () => newsletterSubscriberModule,
};
const subscription = {
  stripeEventId: "evt_created",
  stripeEventCreatedAt: 1000,
  email: "donor@example.com",
  stripeSubscriptionId: "sub_monthly",
  subscriptionStatus: "active",
  cancelAtPeriodEnd: false,
  purpose: "custom",
  amount: 2500,
  currency: "eur",
  stripePriceId: "price_25",
  stripeProductId: "prod_monthly",
  quantity: 1,
};

for (const environment of ["development", "test", "production"]) {
  test(`Stripe configuration selects ${environment} prices and omits disabled monthly donations`, () => {
    const overrides = {
      NODE_ENV: environment,
      NEXT_PUBLIC_DONATIONS_ENABLED: "true",
      NEXT_PUBLIC_MONTHLY_DONATIONS_ENABLED: "true",
    };
    const previous = Object.fromEntries(
      Object.keys(overrides).map((name) => [name, process.env[name]]),
    );
    Object.assign(process.env, overrides);
    const products = environment === "production" ? stripeProducts.production : stripeProducts.test;
    try {
      for (const monthly of ["true", "false", "yes", undefined]) {
        if (monthly === undefined) {
          delete process.env.NEXT_PUBLIC_MONTHLY_DONATIONS_ENABLED;
        } else {
          process.env.NEXT_PUBLIC_MONTHLY_DONATIONS_ENABLED = monthly;
        }
        const config = getStripeConfig();
        expect(config.enabled).toBe(true);
        expect(config.currency).toBe("eur");
        expect(Object.keys(config.donations)).toEqual(
          monthly === "true" ? ["single", "monthly"] : ["single"],
        );
        expect(config.donations.single).toEqual({
          frequency: "once",
          ...products.single,
        });
        if (monthly === "true") {
          expect(config.donations.monthly).toEqual({
            frequency: "monthly",
            ...products.monthly,
          });
        }
        expect(getStripePublicConfig().donations.monthly?.amounts).toEqual(
          monthly === "true" ? [5, 10, 25, 50] : undefined,
        );
      }
      process.env.NEXT_PUBLIC_DONATIONS_ENABLED = "false";
      expect(getStripeConfig().enabled).toBe(false);
    } finally {
      for (const [name, value] of Object.entries(previous)) {
        if (value === undefined) {
          delete process.env[name];
        } else {
          process.env[name] = value;
        }
      }
    }
  });
}

test("Stripe clients use the supplied configuration instead of rereading the environment", () => {
  const previousSecret = process.env.STRIPE_SECRET_KEY;
  const previousWebhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  try {
    process.env.STRIPE_SECRET_KEY = "sk_test_configuration_snapshot";
    process.env.STRIPE_WEBHOOK_SECRET = "whsec_configuration_snapshot";
    const config = getStripeConfig();
    const publicConfig = getStripePublicConfig();
    expect(publicConfig).not.toHaveProperty("secretKey");
    expect(publicConfig).not.toHaveProperty("webhookSecret");
    expect(publicConfig.donations.single).toEqual({ frequency: "once" });
    expect(JSON.stringify(publicConfig.donations)).not.toContain('"productId"');
    expect(JSON.stringify(publicConfig.donations)).not.toContain('"prices"');
    expect(JSON.stringify(publicConfig)).not.toContain("sk_test_configuration_snapshot");
    expect(JSON.stringify(publicConfig)).not.toContain("whsec_configuration_snapshot");
    delete process.env.STRIPE_SECRET_KEY;
    expect(() => getStripeClient(config)).not.toThrow();
    expect(getStripeConfig().configured).toBe(false);
    expect(() => getStripeClient(getStripeConfig())).toThrow("Missing STRIPE_SECRET_KEY");
  } finally {
    if (previousSecret === undefined) {
      delete process.env.STRIPE_SECRET_KEY;
    } else {
      process.env.STRIPE_SECRET_KEY = previousSecret;
    }
    if (previousWebhookSecret === undefined) {
      delete process.env.STRIPE_WEBHOOK_SECRET;
    } else {
      process.env.STRIPE_WEBHOOK_SECRET = previousWebhookSecret;
    }
  }
});

test("Stripe actions load without a key and report missing configuration when called", async () => {
  const previousSecret = process.env.STRIPE_SECRET_KEY;
  delete process.env.STRIPE_SECRET_KEY;

  try {
    const stripeModule: typeof import("../../convex/stripe") = require("../../convex/stripe");
    const t = convexTest(schema, {
      ...modules,
      "../../convex/stripe.ts": async () => stripeModule,
    });

    await expect(
      t.action(internal.stripe.syncCustomer, { customerId: "cus_test" }),
    ).rejects.toThrow("Missing STRIPE_SECRET_KEY in the Convex deployment.");
    await expect(
      t.action(internal.stripe.processCheckout, { sessionId: "cs_test" }),
    ).rejects.toThrow("Missing STRIPE_SECRET_KEY in the Convex deployment.");
  } finally {
    if (previousSecret === undefined) {
      delete process.env.STRIPE_SECRET_KEY;
    } else {
      process.env.STRIPE_SECRET_KEY = previousSecret;
    }
  }
});

async function seedCheckoutContact(
  t: ReturnType<typeof convexTest>,
  email = subscription.email,
  newsletterOptIn = false,
) {
  return t.run(async (ctx) => {
    const now = Date.now();
    const contactId = await ctx.db.insert("contact", {
      email,
      name: "Test Donor",
      locale: "en",
      firstSource: "stripe",
      lastSource: "stripe",
      createdAt: now,
      updatedAt: now,
    });

    if (newsletterOptIn) {
      await ctx.db.insert("newsletterSubscriber", {
        contactId,
        status: "pending",
        consentedAt: now,
        subscribedAt: now,
        createdAt: now,
        updatedAt: now,
      });
    }

    return contactId;
  });
}

test("prepares a donation contact and newsletter subscriber before Stripe checkout", async () => {
  const t = convexTest(schema, modules);
  const previousSecret = process.env.CONVEX_SYNC_SECRET;
  process.env.CONVEX_SYNC_SECRET = "test-sync-secret";

  try {
    const contactId = await t.mutation(api.contact.prepareDonationCheckout, {
      syncSecret: "test-sync-secret",
      email: "Donor@Example.com",
      name: "Test Donor",
      locale: "nl",
      salutation: "mr",
      newsletterOptIn: true,
    });
    const [contact, subscribers] = await t.run(async (ctx) =>
      Promise.all([
        ctx.db.get(contactId),
        ctx.db
          .query("newsletterSubscriber")
          .withIndex("by_contact", (query) => query.eq("contactId", contactId))
          .collect(),
      ]),
    );

    expect(contact).toMatchObject({
      email: "donor@example.com",
      name: "Test Donor",
      locale: "nl",
      salutation: "mr",
    });
    expect(contact?.address).toBeUndefined();
    expect(subscribers).toHaveLength(1);
    expect(subscribers[0]).toMatchObject({
      status: "pending",
      consentedAt: expect.any(Number),
    });
  } finally {
    if (previousSecret === undefined) {
      delete process.env.CONVEX_SYNC_SECRET;
    } else {
      process.env.CONVEX_SYNC_SECRET = previousSecret;
    }
  }
});

test("supports legacy newsletter confirmation, duplicate requests, and expired tokens", async () => {
  const t = convexTest(schema, modules);
  const previousSecret = process.env.CONVEX_SYNC_SECRET;
  process.env.CONVEX_SYNC_SECRET = "test-sync-secret";

  try {
    const initial = await t.mutation(internal.newsletterSubscriber.beginSubscription, {
      syncSecret: "test-sync-secret",
      email: "  Supporter@Example.com ",
      name: "Test Supporter",
      locale: "en",
      confirmationTokenHash: "initial-token-hash",
      confirmationExpiresAt: Date.now() + 60_000,
    });
    const initialSubscriber = await t.run((ctx) =>
      ctx.db.get("newsletterSubscriber", initial.subscriberId),
    );
    const contact = await t.run((ctx) =>
      ctx.db
        .query("contact")
        .withIndex("by_email", (query) => query.eq("email", "supporter@example.com"))
        .unique(),
    );

    expect(initial.requiresConfirmation).toBe(true);
    expect(contact).toMatchObject({
      email: "supporter@example.com",
      name: "Test Supporter",
    });
    expect(initialSubscriber).toMatchObject({
      status: "pending",
      confirmationTokenHash: "initial-token-hash",
    });

    await expect(
      t.mutation(internal.newsletterSubscriber.confirmSubscription, {
        syncSecret: "test-sync-secret",
        confirmationTokenHash: "initial-token-hash",
      }),
    ).resolves.toBe("confirmed");
    await expect(
      t.mutation(internal.newsletterSubscriber.confirmSubscription, {
        syncSecret: "test-sync-secret",
        confirmationTokenHash: "initial-token-hash",
      }),
    ).resolves.toBe("invalid");

    const duplicate = await t.mutation(internal.newsletterSubscriber.beginSubscription, {
      syncSecret: "test-sync-secret",
      email: "supporter@example.com",
      locale: "nl",
      confirmationTokenHash: "duplicate-token-hash",
      confirmationExpiresAt: Date.now() + 60_000,
    });
    const activeSubscriber = await t.run((ctx) =>
      ctx.db.get("newsletterSubscriber", initial.subscriberId),
    );

    expect(duplicate.requiresConfirmation).toBe(false);
    expect(activeSubscriber?.status).toBe("active");
    expect(activeSubscriber?.confirmationTokenHash).toBeUndefined();

    await expect(
      t.mutation(internal.newsletterSubscriber.unsubscribe, {
        syncSecret: "test-sync-secret",
        subscriberId: initial.subscriberId,
      }),
    ).resolves.toBe("unsubscribed");

    const resubscription = await t.mutation(internal.newsletterSubscriber.beginSubscription, {
      syncSecret: "test-sync-secret",
      email: "supporter@example.com",
      locale: "nl",
      confirmationTokenHash: "expired-token-hash",
      confirmationExpiresAt: Date.now() - 1,
    });
    const pendingSubscriber = await t.run((ctx) =>
      ctx.db.get("newsletterSubscriber", initial.subscriberId),
    );

    expect(resubscription.requiresConfirmation).toBe(true);
    expect(pendingSubscriber).toMatchObject({
      status: "pending",
      confirmationTokenHash: "expired-token-hash",
    });
    expect(pendingSubscriber?.unsubscribedAt).toBeUndefined();
    await expect(
      t.mutation(internal.newsletterSubscriber.confirmSubscription, {
        syncSecret: "test-sync-secret",
        confirmationTokenHash: "expired-token-hash",
      }),
    ).resolves.toBe("expired");
  } finally {
    if (previousSecret === undefined) {
      delete process.env.CONVEX_SYNC_SECRET;
    } else {
      process.env.CONVEX_SYNC_SECRET = previousSecret;
    }
  }
});

test("versions purpose changes for prices sharing the monthly donation product", async () => {
  const t = convexTest(schema, modules);
  await seedCheckoutContact(t);
  const contactId = await t.mutation(internal.contactSubscription.syncSubscription, {
    ...subscription,
    purpose: "student",
    amount: 5000,
  });
  const product = subscription.stripeProductId;
  await t.mutation(internal.contactSubscription.syncSubscription, {
    ...subscription,
    stripeEventId: "evt_portal_product_change",
    stripeEventCreatedAt: 2000,
    purpose: "custom",
    stripeProductId: product,
    amount: 1000,
    stripePriceId: "price_custom_10",
  });
  const history = await t.run((ctx) =>
    ctx.db
      .query("donationSubscription")
      .withIndex("by_contact_and_valid_to", (q) => q.eq("contactId", contactId))
      .collect(),
  );
  expect(history).toHaveLength(2);
  expect(history.find((row) => row.validTo === undefined)).toMatchObject({
    contactId,
    purpose: "custom",
    amount: 1000,
    stripeProductId: product,
  });
});

test("versions each monthly subscription without duplicate or stale rows", async () => {
  const t = convexTest(schema, modules);
  await seedCheckoutContact(t);
  const contactId = await t.mutation(internal.contactSubscription.syncSubscription, subscription);
  const changed = {
    ...subscription,
    stripeEventId: "evt_changed",
    stripeEventCreatedAt: 2000,
    amount: 4000,
    stripePriceId: "price_40",
  };
  await t.mutation(internal.contactSubscription.syncSubscription, changed);
  await t.mutation(internal.contactSubscription.syncSubscription, changed);
  await t.mutation(internal.contactSubscription.syncSubscription, {
    ...changed,
    stripeEventId: "evt_unchanged",
    stripeEventCreatedAt: 3000,
  });
  await t.mutation(internal.contactSubscription.syncSubscription, {
    ...subscription,
    stripeEventId: "evt_delayed",
    stripeEventCreatedAt: 1500,
  });
  const rows = await t.run((ctx) =>
    ctx.db
      .query("donationSubscription")
      .withIndex("by_contact_and_valid_to", (q) => q.eq("contactId", contactId))
      .collect(),
  );
  expect(rows).toHaveLength(2);
  expect(rows.find((row) => row.amount === 2500)).toMatchObject({
    validFrom: 1000,
    validTo: 2000,
  });
  expect(rows.find((row) => row.amount === 4000)).toMatchObject({
    validFrom: 2000,
    lastStripeEventCreatedAt: 3000,
  });

  await t.mutation(internal.contactSubscription.syncSubscription, {
    ...changed,
    stripeEventId: "evt_cancel_scheduled",
    stripeEventCreatedAt: 4000,
    cancelAtPeriodEnd: true,
  });
  await t.mutation(internal.contactSubscription.syncSubscription, {
    ...changed,
    stripeEventId: "evt_canceled",
    stripeEventCreatedAt: 5000,
    subscriptionStatus: "canceled",
  });
  await t.mutation(internal.contactSubscription.syncSubscription, {
    ...subscription,
    stripeEventId: "evt_replacement",
    stripeEventCreatedAt: 6000,
    stripeSubscriptionId: "sub_replacement",
  });
  const history = await t.run((ctx) =>
    ctx.db
      .query("donationSubscription")
      .withIndex("by_contact_and_valid_to", (q) => q.eq("contactId", contactId))
      .collect(),
  );
  expect(history).toHaveLength(5);
  expect(history.filter((row) => row.validTo === undefined)).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        contactId,
        stripeSubscriptionId: "sub_monthly",
        amount: 4000,
        status: "canceled",
      }),
      expect.objectContaining({
        contactId,
        stripeSubscriptionId: "sub_replacement",
        amount: 2500,
        status: "active",
      }),
    ]),
  );
});

test("invoice payments do not replace the recurring amount or subscription status", async () => {
  const t = convexTest(schema, modules);
  await seedCheckoutContact(t);
  const contactId = await t.mutation(internal.contactSubscription.syncSubscription, subscription);
  await t.mutation(internal.donation.recordPaid, {
    stripeEventId: "evt_prorated_payment",
    email: subscription.email,
    stripeInvoiceId: "in_prorated",
    purpose: "custom",
    frequency: "monthly",
    amount: 500,
    currency: "eur",
    paidAt: 2000,
  });
  const currentSubscription = await t.run((ctx) =>
    ctx.db
      .query("donationSubscription")
      .withIndex("by_stripe_subscription_and_valid_to", (q) =>
        q.eq("stripeSubscriptionId", subscription.stripeSubscriptionId).eq("validTo", undefined),
      )
      .unique(),
  );
  const donation = await t.run((ctx) =>
    ctx.db
      .query("donation")
      .withIndex("by_invoice", (q) => q.eq("stripeInvoiceId", "in_prorated"))
      .unique(),
  );
  expect(currentSubscription).toMatchObject({
    amount: 2500,
    status: "active",
  });
  expect(donation).toMatchObject({ contactId, amount: 500 });
});

test("a paid donation schedules exactly one receipt and one sponsor notification", async () => {
  receiptEmails.length = 0;
  notificationEmails.length = 0;
  const t = convexTest(schema, modules);
  const contactId = await seedCheckoutContact(t, "donor@example.com", true);
  const payment = {
    stripeEventId: "evt_receipt",
    email: "donor@example.com",
    name: "Test Donor",
    locale: "nl" as const,
    stripePaymentIntentId: "pi_receipt",
    purpose: "materials",
    frequency: "once" as const,
    amount: 1000,
    currency: "eur",
    paidAt: 2000,
  };

  await t.mutation(internal.donation.recordPaid, payment);
  await t.mutation(internal.donation.recordPaid, payment);

  const [donations, subscribers, scheduledFunctions] = await t.run(async (ctx) =>
    Promise.all([
      ctx.db.query("donation").collect(),
      ctx.db.query("newsletterSubscriber").collect(),
      ctx.db.system.query("_scheduled_functions").collect(),
    ]),
  );
  expect(donations).toHaveLength(1);
  expect(donations[0]).toMatchObject({ contactId });
  expect(subscribers).toHaveLength(1);
  expect(subscribers[0]).toMatchObject({
    status: "pending",
    consentedAt: expect.any(Number),
  });
  expect(scheduledFunctions).toHaveLength(2);
  for (const scheduled of scheduledFunctions) {
    expect(scheduled.args[0]).toMatchObject({
      email: payment.email,
      frequency: payment.frequency,
      paymentReference: payment.stripePaymentIntentId,
    });
  }
  await expect
    .poll(() => receiptEmails.filter((reference) => reference === "pi_receipt"))
    .toEqual(["pi_receipt"]);
  await expect
    .poll(() => notificationEmails.filter((reference) => reference === "pi_receipt"))
    .toEqual(["pi_receipt"]);
  await t.finishInProgressScheduledFunctions();
  const finishedFunctions = await t.run((ctx) =>
    ctx.db.system.query("_scheduled_functions").collect(),
  );
  expect(finishedFunctions.map((scheduled) => scheduled.state)).toEqual([
    { kind: "success" },
    { kind: "success" },
  ]);
});

test("a paid webhook cannot create a contact that skipped checkout", async () => {
  const t = convexTest(schema, modules);

  await expect(
    t.mutation(internal.donation.recordPaid, {
      stripeEventId: "evt_unknown_contact",
      email: "unknown@example.com",
      purpose: "custom",
      frequency: "once",
      amount: 1000,
      currency: "eur",
      paidAt: 2000,
    }),
  ).rejects.toThrow("No contact found for Stripe customer unknown@example.com.");

  const contacts = await t.run((ctx) => ctx.db.query("contact").collect());
  expect(contacts).toHaveLength(0);
});

test("renders donation PDF templates with the registered foundation details and logo", async () => {
  const receipt = {
    locale: "nl" as const,
    receiptNumber: "P4G-2026-EX-0001",
    paidAt: Date.UTC(2026, 9, 12),
    amount: 5000,
    currency: "eur",
    paymentReference: "pi_example",
    donorName: "Voorbeeld Donateur",
    donorEmail: "donateur@example.com",
    subscriptionReference: "sub_example",
  };
  const pdfs = [
    await renderOneTimeDonationPdf(receipt),
    await renderMonthlyDonationPdf(receipt),
    await renderSuccessPageDonationPdf(receipt, "once"),
    await renderAnnualDonationOverviewPdf({
      locale: "nl",
      year: 2026,
      donorName: receipt.donorName,
      donorEmail: receipt.donorEmail,
      donations: [{ paidAt: receipt.paidAt, amount: receipt.amount, currency: receipt.currency }],
    }),
  ];

  for (const pdf of pdfs) {
    expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
    expect(pdf.length).toBeGreaterThan(1_000);
    const text = extractReceiptPdfText(pdf);
    expect(text).toContain("42195695");
    expect(text).toContain("8701.31.448");
    expect(pdf.toString("latin1")).toContain("/Width 1254");
    expect(pdf.toString("latin1")).toContain("/Height 1254");
  }
});
