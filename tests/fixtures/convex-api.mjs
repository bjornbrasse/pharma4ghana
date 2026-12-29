import { createServer } from "node:http";

const port = 4200;
const syncSecret = "playwright-convex-sync-secret";
const calls = [];

function respond(response, status, body) {
  response.writeHead(status, { "Content-Type": "application/json" });
  response.end(JSON.stringify(body));
}

const server = createServer(async (request, response) => {
  const url = new URL(request.url ?? "/", `http://${request.headers.host}`);

  if (request.method === "GET" && url.pathname === "/health") {
    response.writeHead(200).end("ok");
    return;
  }

  if (request.method === "GET" && url.pathname === "/api/auth/convex/token") {
    if (request.headers.cookie?.split("; ").includes("playwright_admin=session")) {
      respond(response, 200, { token: "playwright-admin-token" });
    } else {
      respond(response, 401, { error: "Not authenticated." });
    }
    return;
  }

  if (request.method === "GET" && url.pathname === "/calls") {
    respond(
      response,
      200,
      calls.filter((call) => call.args.email === url.searchParams.get("email")),
    );
    return;
  }

  if (
    request.method !== "POST" ||
    (url.pathname !== "/api/mutation" && url.pathname !== "/api/action")
  ) {
    respond(response, 404, { error: "Unknown fixture route." });
    return;
  }

  let body;
  try {
    let raw = "";
    for await (const chunk of request) {
      raw += chunk.toString();
    }
    body = JSON.parse(raw);
  } catch {
    respond(response, 400, { error: "Invalid JSON." });
    return;
  }

  const args = Array.isArray(body?.args) && body.args.length === 1 ? body.args[0] : null;
  if (
    body?.format !== "convex_encoded_json" ||
    !args ||
    typeof args !== "object" ||
    args.syncSecret !== syncSecret ||
    typeof args.email !== "string" ||
    !args.email ||
    (args.locale !== "en" && args.locale !== "nl")
  ) {
    respond(response, 400, { error: "Invalid Convex fixture arguments." });
    return;
  }

  let value;
  if (
    url.pathname === "/api/mutation" &&
    body.path === "contact:prepareDonationCheckout" &&
    typeof args.name === "string" &&
    typeof args.newsletterOptIn === "boolean"
  ) {
    value = "playwright-contact-id";
  } else if (
    url.pathname === "/api/action" &&
    body.path === "newsletterSubscription:requestSubscription" &&
    typeof args.siteUrl === "string"
  ) {
    value = "accepted";
  } else {
    respond(response, 400, { error: "Unsupported Convex function or arguments." });
    return;
  }

  const { syncSecret: _syncSecret, ...recordedArgs } = args;
  calls.push({ path: body.path, args: recordedArgs });
  respond(response, 200, { status: "success", value });
});

server.listen(port, "127.0.0.1", () => {
  console.log(`Convex fixture listening on http://127.0.0.1:${port}`);
});
