import { hashPassword } from "better-auth/crypto";
import { and, eq } from "drizzle-orm";
import { createDb } from "../client";
import { account, auditLogs, user } from "../schema";

async function seedAdmin() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error("ERROR: DATABASE_URL is required to run seed:admin.");
    process.exit(1);
  }

  const adminPassword = process.env.ADMIN_PASSWORD;
  if (!adminPassword || adminPassword.trim().length < 8) {
    console.error(
      "ERROR: ADMIN_PASSWORD is required (minimum 8 characters) in .env. Refusing to seed without an explicit password.",
    );
    process.exit(1);
  }

  const adminEmail = (process.env.ADMIN_EMAIL ?? "admin@rankmitra.local")
    .trim()
    .toLowerCase();
  const adminName = (process.env.ADMIN_NAME ?? "Super Admin").trim();

  const { db, client } = createDb(databaseUrl, { max: 1 });

  try {
    const hashedPassword = await hashPassword(adminPassword);

    const outcome = await db.transaction(async (tx) => {
      const [existingUser] = await tx
        .select()
        .from(user)
        .where(eq(user.email, adminEmail))
        .limit(1);

      let userId: string;
      let action: string;
      let beforeJson: Record<string, unknown> | null = null;

      if (existingUser) {
        userId = existingUser.id;
        action = "SEED_SUPER_ADMIN_ENSURE";
        beforeJson = {
          id: existingUser.id,
          email: existingUser.email,
          role: existingUser.role,
          emailVerified: existingUser.emailVerified,
        };

        await tx
          .update(user)
          .set({
            name: adminName,
            role: "SUPER_ADMIN",
            emailVerified: true,
            updatedAt: new Date(),
          })
          .where(eq(user.id, userId));
      } else {
        userId = crypto.randomUUID();
        action = "SEED_SUPER_ADMIN_CREATE";

        await tx.insert(user).values({
          id: userId,
          name: adminName,
          email: adminEmail,
          role: "SUPER_ADMIN",
          emailVerified: true,
        });
      }

      const [existingAccount] = await tx
        .select()
        .from(account)
        .where(
          and(eq(account.userId, userId), eq(account.providerId, "credential")),
        )
        .limit(1);

      if (existingAccount) {
        await tx
          .update(account)
          .set({
            password: hashedPassword,
            updatedAt: new Date(),
          })
          .where(eq(account.id, existingAccount.id));
      } else {
        await tx.insert(account).values({
          id: crypto.randomUUID(),
          accountId: userId,
          providerId: "credential",
          userId,
          password: hashedPassword,
        });
      }

      await tx.insert(auditLogs).values({
        actorUserId: userId,
        actorRole: "SUPER_ADMIN",
        action,
        targetType: "user",
        targetId: userId,
        beforeJson,
        afterJson: {
          id: userId,
          email: adminEmail,
          name: adminName,
          role: "SUPER_ADMIN",
          emailVerified: true,
        },
        requestId: "seed-admin-cli",
      });

      return { userId, action, email: adminEmail };
    });

    console.log(
      `[seed:admin] ${outcome.action} succeeded for ${outcome.email} (id: ${outcome.userId})`,
    );
  } finally {
    await client.end({ timeout: 5 });
  }
}

void seedAdmin();
