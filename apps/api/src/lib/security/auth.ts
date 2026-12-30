import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { createAccessControl } from "better-auth/plugins/access";
import { admin } from "better-auth/plugins/admin";
import { env } from "../../env";
import { getDb, schema } from "../infra/db";
import { getActiveAllowedOriginsSync } from "../settings/runtime-settings";

const statement = {
  examCycle: ["create", "read", "update", "publish", "delete"],
  parserProfile: ["create", "read", "publish", "rollback"],
  normalizationFormula: ["create", "read", "publish", "rollback"],
  answerKey: ["preview", "publish", "rescore"],
  quarantine: ["read", "review"],
  failedHtml: ["read"],
  studentRecord: ["read", "updateTag", "delete"],
  auditLog: ["read"],
  broadcast: ["send"],
} as const;

export const ac = createAccessControl(statement);

export const rbacRoles = {
  SUPER_ADMIN: ac.newRole({
    examCycle: ["create", "read", "update", "publish", "delete"],
    parserProfile: ["create", "read", "publish", "rollback"],
    normalizationFormula: ["create", "read", "publish", "rollback"],
    answerKey: ["preview", "publish", "rescore"],
    quarantine: ["read", "review"],
    failedHtml: ["read"],
    studentRecord: ["read", "updateTag", "delete"],
    auditLog: ["read"],
    broadcast: ["send"],
  }),
  KEY_MODERATOR: ac.newRole({
    examCycle: ["read"],
    parserProfile: ["read"],
    normalizationFormula: ["read"],
    answerKey: ["preview"],
    quarantine: ["read", "review"],
    failedHtml: ["read"],
    studentRecord: ["read"],
    auditLog: ["read"],
  }),
  SUPPORT: ac.newRole({
    studentRecord: ["read", "updateTag", "delete"],
    auditLog: ["read"],
  }),
} as const;

function createAuthInstance() {
  if (!env.DATABASE_URL) return null;

  const db = getDb();
  if (!db) return null;

  const hasCookieDomain = Boolean(env.COOKIE_DOMAIN);
  const useCrossSite = env.CROSS_SITE_COOKIES;
  const hasGoogleOAuth = Boolean(
    env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET,
  );

  return betterAuth({
    baseURL: env.BETTER_AUTH_URL,
    secret: env.BETTER_AUTH_SECRET ?? "dev-only-change-me-32-character-secret",
    trustedOrigins: async () => getActiveAllowedOriginsSync(),
    database: drizzleAdapter(db, {
      provider: "pg",
      schema,
    }),
    emailAndPassword: {
      enabled: true,
    },
    ...(hasGoogleOAuth
      ? {
          socialProviders: {
            google: {
              clientId: env.GOOGLE_CLIENT_ID as string,
              clientSecret: env.GOOGLE_CLIENT_SECRET as string,
            },
          },
        }
      : {}),
    session: {
      // 7-day rolling session for cross-device student & admin continuity.
      expiresIn: 60 * 60 * 24 * 7,
      updateAge: 60 * 60 * 24,
    },
    ...(hasCookieDomain || useCrossSite
      ? {
          advanced: {
            ...(hasCookieDomain
              ? {
                  crossSubDomainCookies: {
                    enabled: true,
                    domain: env.COOKIE_DOMAIN,
                  },
                }
              : {}),
            ...(useCrossSite
              ? {
                  defaultCookieAttributes: {
                    sameSite: "none" as const,
                    secure: true,
                    httpOnly: true,
                  },
                }
              : {}),
          },
        }
      : {}),
    plugins: [
      admin({
        ac,
        roles: rbacRoles,
        defaultRole: "USER",
        adminRoles: ["SUPER_ADMIN"],
      }),
    ],
  });
}

export const auth = createAuthInstance();
export type AuthInstance = NonNullable<typeof auth>;
