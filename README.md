This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

`npm run dev` starts Convex development and the Next.js development server together.
Convex prepares its deployment and generated types before starting Next.js, then watches for
backend changes while Next.js runs. Use `npm run dev:next` to start only Next.js, or
`npm run convex:dev` to start only Convex. The Playwright development suite uses `dev:next`
so it does not start a Convex watcher.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

Netlify's build deploys Convex using `CONVEX_DEPLOY_KEY`. Configure a production deploy key
for the Production context and a preview deploy key for Deploy Previews and other non-production
contexts. A production key in a preview context would deploy that preview's backend to production.

## Message date migration

The message schema temporarily accepts both `publishedAt`/`createdAt` and `articleDate`.
After deploying the compatible code to each Convex deployment, back up its data and run
`npx convex run migrations:migrateMessageDates` against the intended deployment. Check the
migration status and verify the message count and dates. For production, select the correct
project and use `npx convex run migrations:migrateMessageDates --prod`. Once migration has
completed in every deployment, a follow-up release can require `articleDate` and remove the
legacy fields and compatibility code.

## Stripe donations

The app includes a localized donation flow at `/en/donate` and `/nl/donate` using Stripe Checkout.

Copy the environment template before testing payments:

```bash
cp .env.example .env.local
```

Configure Stripe, Convex, and a shared server-to-Convex secret. Keep donations disabled until those
values have been verified:

```bash
STRIPE_SECRET_KEY=sk_test_your_stripe_secret_key
STRIPE_WEBHOOK_SECRET=whsec_your_stripe_webhook_secret
NEXT_PUBLIC_CONVEX_URL=https://your-deployment.convex.cloud
CONVEX_SYNC_SECRET=generate_a_long_random_secret
NEXT_PUBLIC_DONATIONS_ENABLED=false
NEXT_PUBLIC_MONTHLY_DONATIONS_ENABLED=false
```

Set `STRIPE_SECRET_KEY` separately in both Netlify and the target Convex deployment.
Set `STRIPE_WEBHOOK_SECRET` in that Convex deployment as well. Convex does not inherit
Netlify's environment variables. Use test-mode keys for development or preview deployments
and live-mode keys for production.

Set `NEXT_PUBLIC_DONATIONS_ENABLED=true` only when the Stripe and receipt configuration is ready.
Set `NEXT_PUBLIC_MONTHLY_DONATIONS_ENABLED=true` only when recurring Stripe Checkout is ready.
Both switches are strict opt-ins. Turning off the global switch blocks all new Checkout sessions;
turning off only the monthly switch keeps one-time donations available. Webhooks remain active so
existing recurring payments, subscription changes, and refunds are still processed.
Stripe product and price configuration is read centrally by `getStripeConfig()` through the
`server-only` Next.js entry point in `src/lib/stripe-config.ts` (implementation in
`src/lib/stripe-products.ts`). Convex only imports the shared connection settings in
`src/lib/stripe-runtime-config.ts`; it does not need product/price configuration variables.
It returns the global `enabled` flag, `configured` status, EUR currency, server-only credentials,
webhook secret, portal URL, and optional test API base. Its `donations.single` configuration is
always present; `donations.monthly` is present only when monthly donations are enabled. Both
contain a product ID and their configured price IDs. Single prices are keyed by `25`,
`50`, `100`, and `variable`; monthly prices are keyed by `5`, `10`, `25`, and `50`.
Amounts are in cents; the single variable amount is `null`.
Stripe clients receive their configuration explicitly.
The donation page uses `getStripePublicConfig()`, an explicit whitelist containing only
`enabled`, `configured`, `currency`, donation frequency flags, and allowed monthly amounts,
without product/price IDs. Monthly amounts are derived from the configured prices, not
a separate list or validation helper. Only flags and those amounts are passed to the client
form. Client components never receive credentials, and importing the Next.js configuration
entry point into client code produces a build-time error.
Missing keys do not prevent rendering a disabled donation page, but calling a Stripe client
without a secret key throws an explicit configuration error.
The receipt page and PDF are available only when Stripe reports the donation as paid.
Receipt pages and PDFs use the Pharma4Ghana logo and the KVK/RSIN values from the website footer.
Before Checkout, donors enter their full name, salutation (Mr., Mrs., or Other), email address,
and email confirmation. The website form does not collect an address. Donors can
choose whether to subscribe to the newsletter. Opting in activates the newsletter subscription
immediately and sends a welcome email with an unsubscribe link, without a confirmation step.
The donor's name and email are passed to a newly created Stripe Customer for Checkout, rather
than asking Stripe to create the customer after payment. Checkout receives no additional
name-collection fields. The salutation is stored separately on the contact and in Stripe Customer
metadata. Stripe may still require payment-method-specific cardholder details.
Stripe Checkout collects the billing address and saves it to the Stripe Customer. After a
successful payment, the verified Stripe webhook stores that address on the donor's contact:
one-time donations use Checkout's customer details, and monthly payments use the Stripe Customer.
Each confirmed payment schedules a localized, friendly thank-you email to the donor with their
PDF receipt attached, and a separate notification to `sponsors@pharma4ghana.com` with the donor,
amount, frequency, and payment reference. Duplicate Stripe events do not schedule duplicate emails.
Sponsor notifications are also sent from `sponsors@pharma4ghana.com`.
The two emails are scheduled independently so a delivery failure does not block the other message.
Both subjects start with `TEST` unless `DEV=production` is configured in Convex and the Stripe
event is live-mode. The receipt-preview test actions always use a `TEST` subject.
Submitting a valid donation opens Stripe Checkout in a new tab, leaving the donation page open.
The donor-details dialog closes after Checkout opens successfully. It stays open while the
request is pending or fails, so donors can review their details and retry.
Allow new tabs/popups for the site; blocked tabs and checkout failures show an error on the form.
In development, the donation page remains accessible when donations are disabled so the interface
can be reviewed; checkout remains disabled. In production, the disabled donation page redirects to
the localized home page and the checkout API returns `503`.

### Donation products and prices

Create two Stripe products per environment: a one-time donation product and a monthly donation
product. The single product has EUR 25, 50, and 100 prices and a variable-price reference.
The monthly product has EUR 5, 10, 25, and 50 prices, all recurring every month.
There is no variable monthly option. Single prices must not recur.

| Single option | Configuration key | Amount in cents |
| --- | --- | --- |
| Materials | `25` | 2500 |
| Computer | `50` | 5000 |
| Student | `100` | 10000 |
| Custom | `variable` | Donor-entered amount |

When both frequencies are enabled, monthly is preselected with its green highlight, while
one-time remains on the left. When monthly donations are unavailable, the selector is hidden
and the form uses one-time donations.
The colorful books, computer, and student cards are always shown. Monthly support replaces the
variable card with EUR 5/month on the left and slides the three picture cards to the right,
showing EUR 10, 25, and 50 per month respectively.
Reduced-motion users receive an immediate layout change instead of the slide animation.

All product/price IDs are editable constants in `stripeProducts.test` and
`stripeProducts.production` in `src/lib/stripe-products.ts`. The monthly test product and price
IDs are still placeholders and must be replaced with actual sandbox IDs before testing them.
Product/price IDs are not read from environment variables and do not belong in `.env.local`
or the Convex environment. Stripe secret keys, webhook secrets, and portal URLs remain env values.

`NODE_ENV=production` selects only the production IDs. `NODE_ENV=development` or `test`
selects only the test IDs. There is no fallback between environments.
**A local `next build`/`next start` also uses production IDs**, as do preview builds.
Use appropriately isolated Stripe test-mode IDs and credentials for production-mode tests/previews.
Product and price IDs must exist in the same Stripe account and test/live mode as `STRIPE_SECRET_KEY`.
Checkout verifies that a price is active, has the expected
amount/currency/product, and matches the selected frequency before creating the donor or session.
For a variable one-time donation, the website still collects the amount (EUR 5–1,000,
in whole euros). Checkout validates the configured variable price reference, creates a new
amount-specific Stripe Price using the single `productId`, then uses its generated `priceId`.
Every Checkout line item uses `price`, never inline `price_data`.
Disabled pages, receipts, and webhooks do not require valid donation product/price IDs.

If price switching is enabled in the Customer Portal, set each fixed Stripe Price's
`metadata.purpose` to `materials`, `computer`, or `student`. Webhooks use the current Price's
purpose metadata before the original Checkout subscription metadata, so changes are reflected
in subscription history and donation records without a product-ID mapping in Convex.
Legacy and inline variable prices without purpose metadata retain the subscription's purpose.

### Manage monthly donations

Enable the hosted Customer Portal login link in Stripe Dashboard under **Settings → Billing →
Customer portal**, and enable the payment-detail and subscription-cancellation features donors
should be allowed to use.

Set `STRIPE_CUSTOMER_PORTAL_URL` to the full `https://billing.stripe.com/p/login/...` login URL
(not the `bpc_...` configuration ID). The footer shows a localized English/Dutch management section
when this variable is configured. Stripe verifies access using the donor's email address; the app
does not accept unverified customer IDs or create portal sessions itself.

Use a `test_...` login URL only for test-mode donations. Set a live-mode login URL in the production
environment before building/deploying the site. Leave the variable empty to hide the section.
Portal changes to subscriptions are synchronized through the existing Stripe subscription webhooks.

## Convex donor management

Create or connect a Convex deployment:

```bash
npm run convex:dev
```

The Convex schema contains five application tables:

- `contact`: normalized identities shared by contact, newsletter, and donor records.
- `donor`: Stripe customer and current monthly-subscription information.
- `donationSubscription`: versioned monthly subscriptions linked to a donor, including amount
  (in cents), price, quantity, status, cancellation setting, and `validFrom`/`validTo` timestamps.
- `donation`: successful payments and refund state, deduplicated by Stripe identifiers.
- `newsletterSubscriber`: newsletter consent state linked to a contact.

Set the same randomly generated `CONVEX_SYNC_SECRET` in the Next.js environment and the Convex
deployment:

```bash
npx convex env set CONVEX_SYNC_SECRET your_long_random_secret
```

The contact form and Turnstile-protected newsletter endpoint write through server-only Convex
functions. Newsletter requests activate the subscriber immediately and send a localized welcome
email with no confirmation link. Signed unsubscribe links do not expose email addresses.
Requests for an active address are idempotent; a new opt-in reactivates an unsubscribed address.
Existing confirmation links remain supported for legacy pending records. Admins can also activate
a pending subscriber and send the new welcome email.

Configure `DEV=production`, `SMTP_HOST`, `SMTP_USER`, and `SMTP_PASSWORD` in the Convex deployment
to use real SMTP; without that switch the shared mail transport uses an Ethereal test account. Set
`NEWSLETTER_FROM` when the newsletter sender differs from `SMTP_USER`. `NEXT_PUBLIC_SITE_URL` in the
Next.js environment determines the public confirmation and unsubscribe link origin.
Ethereal captures messages without delivering them to the donor or sponsor inboxes, even if SMTP
credentials exist in `.env.local`. Open the `Preview:` URL logged by `email:sendDonationReceipt`
or `email:sendDonationNotification` in the target Convex deployment's logs to view each message.

### Email templates and previews

Newsletter welcomes, newsletters, donation receipts, and sponsor notifications share the same
email layout, logo, and localized foundation footer. Welcome emails include HTML and plain text,
introduce the newsletter, and retain the signed unsubscribe link.

Signed-in administrators can open `/admin/emails` (Emails → Email previews) to view the templates
with sample data in Dutch or English. Sponsor notifications are in English. Previews never send
email or save changes, and sample unsubscribe links do not unsubscribe real subscribers.
Editing custom emails is not part of this section.

### Stripe webhook

Configure Stripe to send these events to the Convex HTTP endpoint at
`https://<deployment>.convex.site/stripe/webhook`:

- `checkout.session.completed`
- `checkout.session.async_payment_succeeded`
- `invoice.paid`
- `invoice.payment_failed`
- `customer.subscription.created`
- `customer.subscription.updated`
- `customer.subscription.deleted`
- `refund.created`

For local testing with the Stripe CLI:

```bash
stripe listen --forward-to https://<deployment>.convex.site/stripe/webhook
```

Keep this listener running while testing local portal changes. Without a running listener or a
registered reachable Stripe webhook endpoint, Stripe changes cannot reach the local app or Convex.

Copy the CLI's `whsec_...` value to `STRIPE_WEBHOOK_SECRET`. Checkout and subscription events
upsert the contact and donor, `invoice.paid` records each received monthly donation, and refund
events update the original donation instead of deleting financial history.

Subscription webhooks retrieve the latest Stripe subscription before synchronizing. A change to
the recurring amount, price, quantity, status, purpose, or cancellation setting closes the previous
`donationSubscription` version and inserts a new one. History is tracked per Stripe subscription,
so one donor can have multiple recurring gifts without one replacing another. Unchanged states and
repeated webhook deliveries do not add history rows; older
events cannot overwrite newer recorded states. Only subscriptions with `source: donation-page`
metadata are synchronized. A single monthly fixed-price item is supported, including its quantity.
Unsupported donation prices fail the webhook explicitly so Stripe can retry after correction.
Invoice payments remain separate financial records and never overwrite the recurring amount with
a prorated payment. History begins with the first synchronization after this table is deployed;
past subscription changes are not reconstructed from old payments.

Run the subscription persistence tests without writing to a real Convex deployment:

```bash
npx playwright test tests/e2e/subscriptions.spec.ts
```

## Testing payments

Use **Playwright** for the localized donation form, redirect, receipt page, webhook boundary, and PDF
download. Use the Stripe CLI for signed webhook testing against Stripe test mode.

The Playwright development suite uses an isolated Next.js output directory and local Stripe and
Convex HTTP fixtures. Checkout tests do not contact a real Convex deployment or send email.
The development suite starts its own servers on ports 3100, 4100, and 4200 and fails if they
are already in use. The subscription tests use `convex-test` with a test-only receipt email action.
The donation-email tests run the actual email actions with a locally captured mail transport,
checking the thank-you content, PDF attachment, sponsor notification, and test-mode subjects.

```bash
npx playwright test tests/e2e/donations.spec.ts tests/e2e/donation-emails.spec.ts tests/e2e/subscriptions.spec.ts
```

```bash
npm run test:e2e:dev
npm run test:e2e:production
npm run test:e2e
```
