import { createClient, type GenericCtx } from "@convex-dev/better-auth";
import { convex } from "@convex-dev/better-auth/plugins";
import { components } from "./_generated/api";
import type { DataModel } from "./_generated/dataModel";
import { query } from "./_generated/server";
import { betterAuth } from "better-auth/minimal";
import authConfig from "./auth.config";

// biome-ignore lint/style/noNonNullAssertion: We are confident SITE_URL will be defined at runtime
const siteUrl = process.env.SITE_URL!;

// The component client has methods needed for integrating Convex with Better Auth,
// as well as helper methods for general use.
export const authComponent = createClient<DataModel>(components.betterAuth);

// Public sign-up is closed because every signed-in user is an admin.
// Accounts are created via the internal `users:create` action instead.
export const createAuth = (
  ctx: GenericCtx<DataModel>,
  { allowSignUp = false }: { allowSignUp?: boolean } = {},
) => {
  return betterAuth({
    baseURL: siteUrl,
    database: authComponent.adapter(ctx),
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: false,
      disableSignUp: !allowSignUp,
    },
    plugins: [
      // The Convex plugin is required for Convex compatibility
      convex({ authConfig }),
    ],
  });
};

// Example function for getting the current user
// Feel free to edit, omit, etc.
export const getCurrentUser = query({
  args: {},
  handler: async (ctx) => {
    return authComponent.getAuthUser(ctx);
  },
});

// HELPER

export function assertSyncSecret(syncSecret: string) {
  const expectedSecret = process.env.CONVEX_SYNC_SECRET;

  if (!expectedSecret) {
    throw new Error("Missing CONVEX_SYNC_SECRET in the Convex deployment.");
  }

  if (syncSecret !== expectedSecret) {
    throw new Error("Invalid Convex sync secret.");
  }
}
