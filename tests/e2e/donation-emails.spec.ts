import { mock } from "node:test";
import { expect, test } from "@playwright/test";
import { convexTest } from "convex-test";
import nodemailer from "nodemailer";
import { api, internal } from "../../convex/_generated/api";
import * as serverModule from "../../convex/_generated/server";
import * as contactSubscriptionModule from "../../convex/contactSubscription";
import * as donationModule from "../../convex/donation";
import * as emailModule from "../../convex/email";
import * as newsletterSubscriberModule from "../../convex/newsletterSubscriber";
import * as newsletterSubscriptionModule from "../../convex/newsletterSubscription";
import * as stripeClientModule from "../../convex/lib/stripe";
import schema from "../../convex/schema";
import * as stripeEventModule from "../../convex/stripeEvent";
import * as stripeEventActionModule from "../../convex/stripeEventAction";

const modules = {
  "../../convex/_generated/server.ts": async () => serverModule,
  "../../convex/contactSubscription.ts": async () => contactSubscriptionModule,
  "../../convex/donation.ts": async () => donationModule,
  "../../convex/email.ts": async () => emailModule,
  "../../convex/newsletterSubscriber.ts": async () => newsletterSubscriberModule,
  "../../convex/newsletterSubscription.ts": async () => newsletterSubscriptionModule,
  "../../convex/stripeEvent.ts": async () => stripeEventModule,
  "../../convex/stripeEventAction.ts": async () => stripeEventActionModule,
};
const messages: nodemailer.SendMailOptions[] = [];
let previousDev: string | undefined;
let previousSyncSecret: string | undefined;

test.beforeEach(() => {
  previousDev = process.env.DEV;
  previousSyncSecret = process.env.CONVEX_SYNC_SECRET;
  process.env.CONVEX_SYNC_SECRET = "test-newsletter-sync-secret";
  messages.length = 0;
  mock.method(nodemailer, "createTestAccount", async () => ({
    smtp: { host: "localhost", port: 587, secure: false },
    user: "test",
    pass: "test",
  }));
  mock.method(nodemailer, "createTransport", () => ({
    sendMail: async (message: nodemailer.SendMailOptions) => {
      messages.push(message);
      return { response: "Captured locally" };
    },
  }));
});

test.afterEach(() => {
  mock.restoreAll();
  if (previousDev === undefined) {
    delete process.env.DEV;
  } else {
    process.env.DEV = previousDev;
  }
  if (previousSyncSecret === undefined) {
    delete process.env.CONVEX_SYNC_SECRET;
  } else {
    process.env.CONVEX_SYNC_SECRET = previousSyncSecret;
  }
});

async function seedDonor(t: ReturnType<typeof convexTest>) {
  await t.run((ctx) =>
    ctx.db.insert("contact", {
      email: "donor@example.com",
      name: "Friendly Donor",
      locale: "en",
      firstSource: "stripe",
      lastSource: "stripe",
      createdAt: Date.now(),
      updatedAt: Date.now(),
    }),
  );
}

for (const { dev, livemode, testSubject } of [
  { dev: "development", livemode: true, testSubject: true },
  { dev: "production", livemode: false, testSubject: true },
  { dev: "production", livemode: true, testSubject: false },
]) {
  test(`paid checkout emails donor and sponsors once (${dev}, Stripe live=${livemode})`, async () => {
    process.env.DEV = dev;
    const t = convexTest(schema, modules);
    await seedDonor(t);
    const event = {
      id: "evt_donation_email",
      type: "checkout.session.completed",
      livemode,
      created: 1_800_000_000,
      data: {
        object: {
          id: "cs_donation_email",
          customer: "cus_donor",
          mode: "payment",
          payment_status: "paid",
          customer_details: {
            email: "donor@example.com",
            name: "Friendly Donor",
            address: {
              line1: "Donorstraat 2",
              line2: "Apartment 1",
              city: "Amsterdam",
              postal_code: "1000 AA",
              country: "NL",
            },
          },
          amount_total: 2500,
          currency: "eur",
          payment_intent: "pi_donation_email",
          metadata: { source: "donation-page", purpose: "computer", locale: "en" },
        },
      },
    };
    const args = { eventId: event.id, payload: JSON.stringify(event) };
    await t.action(internal.stripeEventAction.processEvent, args);
    await t.action(internal.stripeEventAction.processEvent, args);
    // Stripe can deliver the same payment under a second event ID.
    await t.action(internal.stripeEventAction.processEvent, {
      eventId: "evt_donation_duplicate",
      payload: JSON.stringify({ ...event, id: "evt_donation_duplicate" }),
    });
    await expect.poll(() => messages.length).toBe(2);
    await t.finishInProgressScheduledFunctions();
    const contact = await t.run((ctx) =>
      ctx.db
        .query("contact")
        .withIndex("by_email", (query) => query.eq("email", "donor@example.com"))
        .unique(),
    );
    expect(contact?.address).toEqual({
      line1: "Donorstraat 2",
      line2: "Apartment 1",
      city: "Amsterdam",
      postalCode: "1000 AA",
      country: "NL",
    });

    const donor = messages.find((message) => message.to === "donor@example.com");
    const sponsor = messages.find((message) => message.to === "sponsors@pharma4ghana.com");
    expect(donor).toBeDefined();
    expect(sponsor).toBeDefined();
    expect(sponsor?.from).toBe("sponsors@pharma4ghana.com");
    for (const message of messages) {
      expect(message.subject?.startsWith("TEST")).toBe(testSubject);
    }
    expect(donor?.html).toContain("Dear Friendly,");
    for (const message of [donor, sponsor]) {
      expect(message?.html).toContain("/images/Pharma4Ghana.png");
      expect(message?.html).toContain("42195695");
      expect(message?.html).toContain("8701.31.448");
    }
    expect(donor?.html).toContain("Thank you for your contribution.");
    expect(donor?.text).toContain("Your donation receipt is attached.");
    expect(donor?.attachments).toHaveLength(1);
    const attachment = donor?.attachments?.[0];
    expect(attachment?.contentType).toBe("application/pdf");
    expect(attachment?.filename).toMatch(/^P4G-\d{4}-EX-.+\.pdf$/);
    const content = attachment?.content;
    expect(Buffer.isBuffer(content)).toBe(true);
    if (!Buffer.isBuffer(content)) {
      throw new Error("Donation receipt must contain PDF bytes.");
    }
    expect(content.subarray(0, 4).toString()).toBe("%PDF");
    expect(sponsor?.text).toContain("Donor: Friendly Donor");
    expect(sponsor?.text).toContain("Email: donor@example.com");
    expect(sponsor?.text).toContain("Amount: €25.00");
    expect(sponsor?.text).toContain("Frequency: One-time");
    const filename = attachment?.filename;
    if (typeof filename !== "string") {
      throw new Error("Donation receipt must have a filename.");
    }
    expect(sponsor?.text).toContain(filename.replace(".pdf", ""));
    const scheduled = await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect());
    expect(scheduled.map((job) => job.state)).toEqual([{ kind: "success" }, { kind: "success" }]);
  });
}

test("a monthly donation sends a Dutch thank-you and monthly PDF with a TEST subject", async () => {
  process.env.DEV = "development";
  const t = convexTest(schema, modules);
  await seedDonor(t);
  await t.mutation(internal.donation.recordPaid, {
    stripeEventId: "evt_monthly_email",
    email: "donor@example.com",
    name: "Friendly Donor",
    locale: "nl",
    stripeInvoiceId: "in_monthly_email",
    purpose: "computer",
    frequency: "monthly",
    amount: 2500,
    currency: "eur",
    paidAt: 1_800_000_000_000,
    testMode: true,
  });
  await expect.poll(() => messages.length).toBe(2);
  await t.finishInProgressScheduledFunctions();
  const donor = messages.find((message) => message.to === "donor@example.com");
  expect(donor?.subject).toBe("TEST Uw donatiebewijs van Pharma4Ghana");
  expect(donor?.html).toContain("Beste Friendly,");
  expect(donor?.html).toContain("Hartelijk dank voor uw bijdrage.");
  expect(donor?.attachments?.[0].filename).toMatch(/^P4G-\d{4}-MD-.+\.pdf$/);
  expect(messages.find((message) => message.to === "sponsors@pharma4ghana.com")?.text).toContain(
    "Frequency: Monthly",
  );
});

test("a failed donor email does not prevent the sponsor notification", async () => {
  mock.method(nodemailer, "createTransport", () => ({
    sendMail: async (message: nodemailer.SendMailOptions) => {
      if (message.to === "donor@example.com") {
        throw new Error("SMTP delivery failed");
      }
      messages.push(message);
      return { response: "Captured locally" };
    },
  }));
  const t = convexTest(schema, modules);
  await seedDonor(t);
  await t.mutation(internal.donation.recordPaid, {
    stripeEventId: "evt_delivery_failure",
    email: "donor@example.com",
    purpose: "computer",
    frequency: "once",
    amount: 2500,
    currency: "eur",
    paidAt: 1_800_000_000_000,
  });
  await expect
    .poll(() => messages.map((message) => message.to))
    .toEqual(["sponsors@pharma4ghana.com"]);
  await t.finishInProgressScheduledFunctions();
  const scheduled = await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect());
  expect(scheduled.map((job) => job.state.kind).sort()).toEqual(["failed", "success"]);
});

test("an unpaid checkout does not send donation emails", async () => {
  const t = convexTest(schema, modules);
  await seedDonor(t);
  const event = {
    id: "evt_unpaid_email",
    type: "checkout.session.completed",
    created: 1_800_000_000,
    livemode: false,
    data: {
      object: {
        id: "cs_unpaid_email",
        customer: "cus_donor",
        mode: "payment",
        payment_status: "unpaid",
        customer_details: {
          email: "donor@example.com",
          address: { line1: "Unpaid address", city: "Amsterdam", country: "NL" },
        },
        metadata: { source: "donation-page" },
      },
    },
  };
  await t.action(internal.stripeEventAction.processEvent, {
    eventId: event.id,
    payload: JSON.stringify(event),
  });
  await t.finishInProgressScheduledFunctions();
  expect(messages).toEqual([]);
  expect(await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect())).toEqual([]);
  const contact = await t.run((ctx) =>
    ctx.db
      .query("contact")
      .withIndex("by_email", (query) => query.eq("email", "donor@example.com"))
      .unique(),
  );
  expect(contact?.address).toBeUndefined();
});

for (const pricePurpose of [undefined, "computer"]) {
  test(`a paid monthly invoice saves the Stripe address and price purpose (${pricePurpose ?? "legacy metadata"})`, async () => {
    const t = convexTest(schema, modules);
    await seedDonor(t);
    mock.method(stripeClientModule, "getStripeClient", () => ({
      customers: {
        retrieve: async () => ({
          email: "donor@example.com",
          name: "Friendly Donor",
          address: {
            line1: "Monthly donor street 3",
            line2: "Apartment 2",
            city: "Accra",
            postal_code: "GA-123-4567",
            country: "GH",
          },
        }),
      },
      subscriptions: {
        retrieve: async () => ({
          id: "sub_monthly_address",
          customer: "cus_donor",
          metadata: { source: "donation-page", locale: "en", purpose: "custom" },
          status: "active",
          cancel_at_period_end: false,
          items: {
            data: [
              {
                quantity: 1,
                price: {
                  id: "price_monthly_address",
                  product: "prod_monthly_address",
                  unit_amount: 2500,
                  currency: "eur",
                  metadata: pricePurpose ? { purpose: pricePurpose } : {},
                  recurring: { interval: "month", interval_count: 1 },
                },
              },
            ],
          },
        }),
      },
      invoices: {
        retrieve: async () => ({
          payments: {
            data: [{ status: "paid", payment: { payment_intent: "pi_monthly_address" } }],
          },
        }),
      },
    }));
    const event = {
      id: "evt_monthly_address",
      type: "invoice.paid",
      created: 1_800_000_000,
      livemode: false,
      data: {
        object: {
          id: "in_monthly_address",
          customer: "cus_donor",
          amount_paid: 2500,
          currency: "eur",
          parent: { subscription_details: { subscription: "sub_monthly_address" } },
          status_transitions: { paid_at: 1_800_000_000 },
        },
      },
    };
    await t.action(internal.stripeEventAction.processEvent, {
      eventId: event.id,
      payload: JSON.stringify(event),
    });
    await expect.poll(() => messages.length).toBe(2);
    await t.finishInProgressScheduledFunctions();
    const contact = await t.run((ctx) =>
      ctx.db
        .query("contact")
        .withIndex("by_email", (query) => query.eq("email", "donor@example.com"))
        .unique(),
    );
    expect(contact?.address).toEqual({
      line1: "Monthly donor street 3",
      line2: "Apartment 2",
      city: "Accra",
      postalCode: "GA-123-4567",
      country: "GH",
    });
    const [donations, subscriptions] = await t.run(async (ctx) =>
      Promise.all([
        ctx.db
          .query("donation")
          .withIndex("by_invoice", (q) => q.eq("stripeInvoiceId", "in_monthly_address"))
          .collect(),
        ctx.db
          .query("donationSubscription")
          .withIndex("by_stripe_subscription_and_valid_to", (q) =>
            q.eq("stripeSubscriptionId", "sub_monthly_address").eq("validTo", undefined),
          )
          .collect(),
      ]),
    );
    expect(donations).toHaveLength(1);
    expect(subscriptions).toHaveLength(1);
    expect(donations[0].purpose).toBe(pricePurpose ?? "custom");
    expect(subscriptions[0].purpose).toBe(pricePurpose ?? "custom");
  });
}

for (const locale of ["en", "nl"] as const) {
  test(`newsletter signup is immediate with one welcome email and no confirmation (${locale})`, async () => {
    process.env.DEV = "development";
    const t = convexTest(schema, modules);
    const args = {
      syncSecret: "test-newsletter-sync-secret",
      email: "Friendly@Example.com",
      name: "Friendly Donor",
      locale,
      siteUrl: "https://pharma4ghana.com",
    };
    await t.action(api.newsletterSubscription.requestSubscription, args);
    await t.action(api.newsletterSubscription.requestSubscription, args);
    const subscribers = await t.run((ctx) => ctx.db.query("newsletterSubscriber").collect());
    expect(subscribers).toHaveLength(1);
    expect(subscribers[0]).toMatchObject({
      status: "active",
      consentedAt: expect.any(Number),
    });
    expect(subscribers[0].confirmationTokenHash).toBeUndefined();
    expect(subscribers[0].confirmationExpiresAt).toBeUndefined();
    expect(messages).toHaveLength(1);
    expect(messages[0].to).toBe("friendly@example.com");
    expect(messages[0].subject).toBe(
      locale === "nl"
        ? "TEST Welkom bij de Pharma4Ghana-nieuwsbrief"
        : "TEST Welcome to the Pharma4Ghana newsletter",
    );
    const text = messages[0].text;
    expect(messages[0].html).toContain("/images/Pharma4Ghana.png");
    expect(messages[0].html).toContain("42195695");
    expect(messages[0].html).toContain("8701.31.448");
    expect(messages[0].html).toContain(
      locale === "nl" ? "Vught, Nederland" : "Vught, The Netherlands",
    );
    expect(messages[0].html).toContain(locale === "nl" ? "Lees onze verhalen" : "Read our stories");
    expect(text).toContain(locale === "nl" ? "WELKOM FRIENDLY" : "WELCOME FRIENDLY");
    expect(text).not.toMatch(/confirm|bevestig|48 hours|48 uur/i);
    expect(text).not.toContain("/api/newsletter/confirm");
    if (typeof text !== "string") {
      throw new Error("Welcome email must contain text.");
    }
    const unsubscribeUrl = text.match(
      /https:\/\/pharma4ghana\.com\/api\/newsletter\/unsubscribe\?token=[^\s\]]+/,
    )?.[0];
    if (!unsubscribeUrl) {
      throw new Error("Welcome email must contain an unsubscribe URL.");
    }
    expect(unsubscribeUrl).not.toContain("friendly@example.com");
    const token = new URL(unsubscribeUrl).searchParams.get("token");
    if (!token) {
      throw new Error("Unsubscribe URL must contain a signed token.");
    }
    await expect(
      t.action(api.newsletterSubscription.unsubscribe, {
        syncSecret: args.syncSecret,
        token: `${token}tampered`,
      }),
    ).resolves.toBe("invalid");
    await expect(
      t.action(api.newsletterSubscription.unsubscribe, { syncSecret: args.syncSecret, token }),
    ).resolves.toBe("unsubscribed");
    await t.action(api.newsletterSubscription.requestSubscription, args);
    expect(messages).toHaveLength(2);
    const reactivated = await t.run((ctx) => ctx.db.get(subscribers[0]._id));
    expect(reactivated?.status).toBe("active");
    expect(reactivated?.unsubscribedAt).toBeUndefined();
  });
}

test("a fresh signup activates a legacy pending subscriber without confirmation", async () => {
  const t = convexTest(schema, modules);
  const args = {
    syncSecret: "test-newsletter-sync-secret",
    email: "pending@example.com",
    name: "Pending Donor",
    locale: "en" as const,
  };
  const pending = await t.mutation(internal.newsletterSubscriber.beginSubscription, {
    ...args,
    confirmationTokenHash: "legacy-token",
    confirmationExpiresAt: Date.now() + 60_000,
  });
  await t.action(api.newsletterSubscription.requestSubscription, {
    ...args,
    siteUrl: "https://pharma4ghana.com",
  });
  const activated = await t.run((ctx) => ctx.db.get(pending.subscriberId));
  expect(activated?.status).toBe("active");
  expect(activated?.confirmationTokenHash).toBeUndefined();
  expect(activated?.confirmationExpiresAt).toBeUndefined();
  expect(messages).toHaveLength(1);
  await expect(
    t.mutation(internal.newsletterSubscriber.confirmSubscription, {
      syncSecret: args.syncSecret,
      confirmationTokenHash: "legacy-token",
    }),
  ).resolves.toBe("invalid");
});

test("welcome signup reports invalid credentials and invalid email without sending mail", async () => {
  const t = convexTest(schema, modules);
  const args = {
    syncSecret: "test-newsletter-sync-secret",
    email: "valid@example.com",
    locale: "en" as const,
    siteUrl: "https://pharma4ghana.com",
  };
  await expect(
    t.action(api.newsletterSubscription.requestSubscription, { ...args, syncSecret: "incorrect" }),
  ).rejects.toThrow();
  await expect(
    t.action(api.newsletterSubscription.requestSubscription, { ...args, email: "invalid-email" }),
  ).rejects.toThrow("Invalid email address");
  expect(messages).toEqual([]);
  expect(await t.run((ctx) => ctx.db.query("newsletterSubscriber").collect())).toEqual([]);
});
