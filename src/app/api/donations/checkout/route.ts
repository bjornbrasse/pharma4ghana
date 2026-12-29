import { type NextRequest, NextResponse } from "next/server";
import { prepareDonationCheckout, subscribeToNewsletter } from "@/lib/convex-server";
import { donationCheckoutSchema } from "@/lib/donation-schema";
import { getSiteUrl } from "@/lib/site-url";
import { getStripeClient, getStripeConfig } from "@/lib/stripe";

export const runtime = "nodejs";

function invalidDonationResponse() {
  return NextResponse.json(
    { error: "Invalid donation. Check your amount, name, salutation, and email address." },
    { status: 400 },
  );
}

export async function POST(request: NextRequest) {
  const stripeConfig = getStripeConfig();
  if (!stripeConfig.enabled) {
    return NextResponse.json({ error: "Donations are temporarily unavailable." }, { status: 503 });
  }

  try {
    let body: unknown;

    try {
      body = await request.json();
    } catch {
      return invalidDonationResponse();
    }

    const parsedDonation = donationCheckoutSchema.safeParse(body);

    if (!parsedDonation.success) {
      return invalidDonationResponse();
    }

    const {
      amount,
      frequency,
      locale,
      purpose,
      donorName,
      donorSalutation,
      donorEmail,
      newsletterOptIn,
    } = parsedDonation.data;
    const donation =
      frequency === "monthly" ? stripeConfig.donations.monthly : stripeConfig.donations.single;
    if (!donation) {
      return NextResponse.json(
        { error: "Monthly donations are temporarily unavailable." },
        { status: 503 },
      );
    }

    const recurring = donation.frequency === "monthly";
    const productId = donation.productId;
    if (!productId) {
      throw new Error(`Missing Stripe ${frequency} donation product configuration.`);
    }
    const amountInCents = Math.round(amount * 100);
    const priceOption =
      donation.frequency === "monthly"
        ? Object.values(donation.prices).find((price) => price.amount === amountInCents)
        : purpose === "custom"
          ? donation.prices.variable
          : Object.values(donation.prices).find((price) => price.amount === amountInCents);
    if (!priceOption) {
      return invalidDonationResponse();
    }
    if (priceOption.amount !== null && priceOption.amount !== amountInCents) {
      return invalidDonationResponse();
    }
    if (!priceOption.priceId) {
      throw new Error(`Missing Stripe ${frequency} donation price configuration.`);
    }

    const stripe = getStripeClient(stripeConfig);
    let priceId: string = priceOption.priceId;
    const price = await stripe.prices.retrieve(priceId);
    const priceProductId = typeof price.product === "string" ? price.product : price.product.id;
    if (
      !price.active ||
      price.currency !== stripeConfig.currency ||
      (priceOption.amount !== null && price.unit_amount !== amountInCents) ||
      priceProductId !== productId ||
      (recurring
        ? price.type !== "recurring" ||
          price.recurring?.interval !== "month" ||
          price.recurring.interval_count !== 1
        : price.type !== "one_time")
    ) {
      throw new Error(`Invalid Stripe ${frequency} EUR ${amount} donation price configuration.`);
    }
    if (priceOption.amount === null) {
      const price = await stripe.prices.create({
        product: productId,
        currency: stripeConfig.currency,
        unit_amount: amountInCents,
        metadata: { purpose },
      });
      priceId = price.id;
    }
    const origin = request.nextUrl.origin;
    const newsletterMetadata = newsletterOptIn ? "true" : "false";

    await prepareDonationCheckout({
      email: donorEmail,
      name: donorName,
      salutation: donorSalutation,
      locale,
      newsletterOptIn,
    });

    if (newsletterOptIn) {
      try {
        await subscribeToNewsletter({
          email: donorEmail,
          name: donorName,
          locale,
          siteUrl: getSiteUrl(),
        });
      } catch (error) {
        console.error("Failed to send donation newsletter welcome.", error);
      }
    }

    const customer = await stripe.customers.create({
      email: donorEmail,
      name: donorName,
      individual_name: donorName,
      metadata: { salutation: donorSalutation },
    });
    const session = await stripe.checkout.sessions.create({
      mode: recurring ? "subscription" : "payment",
      ...(!recurring ? { submit_type: "donate" as const } : {}),
      customer: customer.id,
      customer_update: { address: "auto" },
      billing_address_collection: "required",
      success_url: `${origin}/${locale}/donate/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/${locale}/donate?status=cancel`,
      line_items: [
        {
          quantity: 1,
          price: priceId,
        },
      ],
      metadata: {
        amount_eur: amount.toFixed(2),
        frequency,
        locale,
        newsletter_opt_in: newsletterMetadata,
        purpose,
        source: "donation-page",
      },
      ...(recurring
        ? {
            subscription_data: {
              metadata: {
                locale,
                newsletter_opt_in: newsletterMetadata,
                purpose,
                source: "donation-page",
              },
            },
          }
        : {
            payment_intent_data: {
              metadata: {
                locale,
                purpose,
                source: "donation-page",
              },
            },
          }),
      payment_method_types: ["ideal", "card"],
      custom_text: {
        // terms_of_service_acceptance: {
        //   message: "Door te doneren ga je akkoord met onze algemene voorwaarden."},
        // submit: {
        //   message: 'Gebruik bij voorkeur iDEAL ivm. lagere transactiekosten.',
        // },
      },
      wallet_options: {
        link: { display: "never" },
      },
    });

    if (!session.url) {
      return NextResponse.json({ error: "Stripe did not return a checkout URL." }, { status: 500 });
    }

    return NextResponse.json({ url: session.url });
  } catch (error) {
    console.error("Failed to create Stripe checkout session", error);

    return NextResponse.json({ error: "Unable to start Stripe checkout." }, { status: 500 });
  }
}
