import { type AdminRole, adminRoleSchema } from "@repo/shared";
import type { Context } from "hono";
import { createMiddleware } from "hono/factory";
import { auth } from "../lib/security/auth";

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: string;
}

export interface AuthSession {
  id: string;
  userId: string;
  expiresAt: Date;
}

export interface AuthVariables {
  authUser: AuthUser;
  authSession: AuthSession;
}

/**
 * Reads the authenticated user set by `requireSession` / `requireRole`.
 * Keeps RBAC middleware running before Hono v5 `defineHandler` schema validation.
 */
export function getAuthUser(c: Context): AuthUser {
  const user = (c as unknown as Context<{ Variables: AuthVariables }>).get(
    "authUser",
  );
  if (!user) {
    throw new Error("getAuthUser called without requireRole/requireSession");
  }
  return user;
}

export const requireSession = createMiddleware<{ Variables: AuthVariables }>(
  async (c, next) => {
    if (!auth) {
      return c.json({ error: "Authentication service is not configured" }, 503);
    }

    const sessionResult = await auth.api.getSession({
      headers: c.req.raw.headers,
    });

    if (!sessionResult) {
      return c.json({ error: "Unauthorized" }, 401);
    }

    c.set("authUser", {
      id: sessionResult.user.id,
      email: sessionResult.user.email,
      name: sessionResult.user.name,
      role: sessionResult.user.role ?? "USER",
    });
    c.set("authSession", {
      id: sessionResult.session.id,
      userId: sessionResult.session.userId,
      expiresAt: sessionResult.session.expiresAt,
    });

    await next();
  },
);

export function requireRole(...allowedRoles: AdminRole[]) {
  return createMiddleware<{ Variables: AuthVariables }>(async (c, next) => {
    if (!auth) {
      return c.json({ error: "Authentication service is not configured" }, 503);
    }

    const sessionResult = await auth.api.getSession({
      headers: c.req.raw.headers,
    });

    if (!sessionResult) {
      return c.json({ error: "Unauthorized" }, 401);
    }

    const roleCheck = adminRoleSchema.safeParse(sessionResult.user.role);
    if (!roleCheck.success || !allowedRoles.includes(roleCheck.data)) {
      return c.json({ error: "Forbidden" }, 403);
    }

    c.set("authUser", {
      id: sessionResult.user.id,
      email: sessionResult.user.email,
      name: sessionResult.user.name,
      role: roleCheck.data,
    });
    c.set("authSession", {
      id: sessionResult.session.id,
      userId: sessionResult.session.userId,
      expiresAt: sessionResult.session.expiresAt,
    });

    await next();
  });
}
