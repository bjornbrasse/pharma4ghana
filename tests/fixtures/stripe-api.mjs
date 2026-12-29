import { createServer } from "node:http";

const port = 4100;
let lastCheckoutRequest = null;
let lastCustomerRequest = null;
let priceOverrides = {};
let lastPriceRequest = null;

if (!process.env.STRIPE_FIXTURE_PRODUCTS) {
  throw new Error("Missing STRIPE_FIXTURE_PRODUCTS for the Stripe API fixture.");
}
const products = JSON.parse(process.env.STRIPE_FIXTURE_PRODUCTS);
const prices = new Map(
  Object.entries(products).flatMap(([frequency, product]) =>
    Object.entries(product.prices).map(([option, price]) => [
      price.priceId,
      {
        id: price.priceId,
        object: "price",
        active: true,
        currency: "eur",
        product: product.productId,
        unit_amount: price.amount,
        type: frequency === "monthly" ? "recurring" : "one_time",
        recurring: frequency === "monthly" ? { interval: "month", interval_count: 1 } : null,
        metadata: {
          purpose:
            frequency === "monthly"
              ? "custom"
              : {
                  25: "materials",
                  50: "computer",
                  100: "student",
                  variable: "custom",
                }[option],
        },
      },
    ]),
  ),
);

function checkoutSession(id, paymentStatus) {
  return {
    id,
    object: "checkout.session",
    amount_total: 2000,
    created: 1_735_689_600,
    currency: "eur",
    customer_details: {
      address: {
        city: "Amsterdam",
        country: "NL",
        line1: "Donorstraat 2",
        line2: null,
        postal_code: "1000 AA",
        state: null,
      },
      email: "donor@example.com",
      name: "Test Donor",
    },
    metadata: {
      amount_eur: "20.00",
      locale: "en",
      source: "donation-page",
    },
    mode: "payment",
    payment_intent: {
      id: "pi_test_paid_donation",
      object: "payment_intent",
    },
    payment_method_types: ["card"],
    payment_status: paymentStatus,
    status: paymentStatus === "paid" ? "complete" : "open",
  };
}

const server = createServer(async (request, response) => {
  const url = new URL(request.url ?? "/", `http://${request.headers.host}`);

  if (request.method === "GET" && url.pathname === "/health") {
    response.writeHead(200).end("ok");
    return;
  }

  if (request.method === "POST" && url.pathname === "/price-overrides") {
    let body = "";
    for await (const chunk of request) {
      body += chunk.toString();
    }
    priceOverrides = JSON.parse(body);
    response.writeHead(200).end("ok");
    return;
  }

  const priceMatch = url.pathname.match(/^\/v1\/prices\/([^/]+)$/);
  if (request.method === "GET" && priceMatch) {
    const price = prices.get(decodeURIComponent(priceMatch[1]));
    response.writeHead(price ? 200 : 404, { "Content-Type": "application/json" });
    response.end(
      JSON.stringify(
        price
          ? { ...price, ...priceOverrides }
          : { error: { message: "Unknown Stripe fixture price." } },
      ),
    );
    return;
  }

  if (request.method === "POST" && url.pathname === "/v1/prices") {
    let body = "";
    for await (const chunk of request) {
      body += chunk.toString();
    }
    lastPriceRequest = Object.fromEntries(new URLSearchParams(body));
    response.writeHead(200, { "Content-Type": "application/json" });
    response.end(
      JSON.stringify({
        id: "price_test_single_variable_amount",
        object: "price",
        active: true,
        currency: lastPriceRequest.currency,
        product: lastPriceRequest.product,
        unit_amount: Number(lastPriceRequest.unit_amount),
        type: "one_time",
      }),
    );
    return;
  }

  if (request.method === "GET" && url.pathname === "/price-request") {
    response.writeHead(200, { "Content-Type": "application/json" });
    response.end(JSON.stringify(lastPriceRequest));
    return;
  }

  if (request.method === "POST" && url.pathname === "/v1/checkout/sessions") {
    let body = "";
    for await (const chunk of request) {
      body += chunk.toString();
    }
    lastCheckoutRequest = Object.fromEntries(new URLSearchParams(body));
    const session = checkoutSession("cs_test_paid", "paid");
    response.writeHead(200, { "Content-Type": "application/json" });
    response.end(
      JSON.stringify({
        ...session,
        url: "http://127.0.0.1:3100/en/donate/success?session_id=cs_test_paid",
      }),
    );
    return;
  }

  if (request.method === "POST" && url.pathname === "/v1/customers") {
    let body = "";
    for await (const chunk of request) {
      body += chunk.toString();
    }
    lastCustomerRequest = Object.fromEntries(new URLSearchParams(body));
    response.writeHead(200, { "Content-Type": "application/json" });
    response.end(
      JSON.stringify({
        id: "cus_test_donor",
        object: "customer",
        email: lastCustomerRequest.email,
        name: lastCustomerRequest.name,
      }),
    );
    return;
  }

  if (request.method === "GET" && url.pathname === "/checkout-request") {
    response.writeHead(200, { "Content-Type": "application/json" });
    response.end(JSON.stringify(lastCheckoutRequest));
    return;
  }

  if (request.method === "GET" && url.pathname === "/customer-request") {
    response.writeHead(200, { "Content-Type": "application/json" });
    response.end(JSON.stringify(lastCustomerRequest));
    return;
  }

  const sessionMatch = url.pathname.match(/^\/v1\/checkout\/sessions\/(cs_test_[a-z]+)$/);

  if (request.method === "GET" && sessionMatch) {
    const id = sessionMatch[1];
    const paymentStatus = id === "cs_test_paid" ? "paid" : "unpaid";
    response.writeHead(200, { "Content-Type": "application/json" });
    response.end(JSON.stringify(checkoutSession(id, paymentStatus)));
    return;
  }

  response.writeHead(404, { "Content-Type": "application/json" });
  response.end(JSON.stringify({ error: { message: "Fixture route not found" } }));
});

server.listen(port, "127.0.0.1", () => {
  console.log(`Stripe fixture listening on http://127.0.0.1:${port}`);
});
