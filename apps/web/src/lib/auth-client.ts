"use client";

import { adminClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import { resolveApiBaseUrl } from "@/lib/http";

/**
 * Self-hosted Better Auth client talking directly to our Hono API.
 * Uses resolveApiBaseUrl() so LAN devices (e.g. http://192.168.31.235:3000) hit the LAN API host.
 */
export const authClient = createAuthClient({
  baseURL: resolveApiBaseUrl(),
  plugins: [adminClient()],
  fetchOptions: {
    credentials: "include",
  },
});

export const { useSession, signIn, signUp, signOut } = authClient;
