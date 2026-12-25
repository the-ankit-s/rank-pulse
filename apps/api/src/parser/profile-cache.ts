import {
  type MarkingScheme,
  markingSchemeSchema,
  type ParserProfileConfig,
  parserProfileConfigSchema,
} from "@repo/shared";
import { env } from "../env";
import { eq, getDb, schema } from "../lib/db";
import {
  createRedisClient,
  getRedisClient,
  REDIS_INVALIDATION_CHANNELS,
} from "../lib/redis";
import { cacheKeys, storage } from "../lib/storage";
import { logger } from "../logger";

export interface ActiveExamCycleContext {
  examCycleId: string;
  parserProfileId: string;
  parserProfileVersion: number;
  profile: ParserProfileConfig;
  markingScheme: MarkingScheme;
  allowedHosts: string[];
  parseFailureThresholdPct: string;
}

const memoryFallbackOverrides = new Map<string, ActiveExamCycleContext>();

export function registerCycleContextForTesting(
  context: ActiveExamCycleContext,
): void {
  memoryFallbackOverrides.set(context.examCycleId, context);
}

export function clearCycleContextOverrides(): void {
  memoryFallbackOverrides.clear();
}

export async function getActiveExamCycleContext(
  examCycleId: string,
): Promise<ActiveExamCycleContext | null> {
  const key = cacheKeys.parserProfile(examCycleId);
  const cached = await storage.getItem<ActiveExamCycleContext>(key);
  if (cached) {
    // Re-validate declarative profile on read from cache.
    const validProfile = parserProfileConfigSchema.safeParse(cached.profile);
    if (validProfile.success) {
      return { ...cached, profile: validProfile.data };
    }
    await storage.removeItem(key);
  }

  const override = memoryFallbackOverrides.get(examCycleId);
  if (override) {
    const validated: ActiveExamCycleContext = {
      ...override,
      profile: parserProfileConfigSchema.parse(override.profile),
      markingScheme: markingSchemeSchema.parse(override.markingScheme),
    };
    await storage.setItem(key, validated);
    return validated;
  }

  const db = getDb();
  if (!db) return null;

  const [cycle] = await db
    .select()
    .from(schema.examCycles)
    .where(eq(schema.examCycles.id, examCycleId))
    .limit(1);

  if (!cycle?.activeParserProfileId) return null;

  const [profileRow] = await db
    .select()
    .from(schema.parserProfiles)
    .where(eq(schema.parserProfiles.id, cycle.activeParserProfileId))
    .limit(1);

  if (!profileRow) return null;

  const context: ActiveExamCycleContext = {
    examCycleId: cycle.id,
    parserProfileId: profileRow.id,
    parserProfileVersion: profileRow.version,
    profile: parserProfileConfigSchema.parse(profileRow.profileJson),
    markingScheme: markingSchemeSchema.parse(cycle.markingScheme),
    allowedHosts: cycle.allowedHosts,
    parseFailureThresholdPct: cycle.parseFailureThresholdPct,
  };

  await storage.setItem(key, context);
  return context;
}

export async function invalidateParserProfileCache(
  examCycleId: string,
): Promise<void> {
  await storage.removeItem(cacheKeys.parserProfile(examCycleId));
  const redis = getRedisClient();
  if (redis) {
    await redis
      .publish(REDIS_INVALIDATION_CHANNELS.parserProfile, examCycleId)
      .catch((err) => {
        logger.error(
          { err, examCycleId },
          "Failed to publish parser profile invalidation",
        );
      });
  }
}

export async function startParserProfileInvalidationListener(): Promise<
  (() => Promise<void>) | null
> {
  if (!env.REDIS_URL) return null;
  const subscriber = createRedisClient(env.REDIS_URL);
  await subscriber.subscribe(REDIS_INVALIDATION_CHANNELS.parserProfile);

  subscriber.on("message", (channel, examCycleId) => {
    if (channel === REDIS_INVALIDATION_CHANNELS.parserProfile) {
      void storage.removeItem(cacheKeys.parserProfile(examCycleId));
      logger.info({ examCycleId }, "Invalidated parser profile cache");
    }
  });

  return async () => {
    await subscriber.unsubscribe(REDIS_INVALIDATION_CHANNELS.parserProfile);
    await subscriber.quit().catch(() => {
      subscriber.disconnect();
    });
  };
}
