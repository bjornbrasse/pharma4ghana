"use client";

import type { ReactNode } from "react";
import { ConvexReactClient } from "convex/react";
import { authClient } from "@/lib/auth-client";
import { ConvexBetterAuthProvider } from "@convex-dev/better-auth/react";

// biome-ignore lint/style/noNonNullAssertion: We are confident NEXT_PUBLIC_CONVEX_URL will be defined at runtime
const convex = new ConvexReactClient(process.env.NEXT_PUBLIC_CONVEX_URL!);

export function ConvexClientProvider({
  children,
  initialToken,
}: {
  children: ReactNode;
  initialToken?: string | null;
}) {
  return (
    <ConvexBetterAuthProvider
      client={convex}
      authClient={
        authClient as unknown as React.ComponentProps<typeof ConvexBetterAuthProvider>["authClient"]
      }
      initialToken={initialToken}
    >
      {children}
    </ConvexBetterAuthProvider>
  );
}
