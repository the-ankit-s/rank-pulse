import {
  type MarkingScheme,
  markingSchemeSchema,
  normalizeLegacyParserProfile,
  type ParserProfileConfig,
  parserProfileConfigSchema,
} from "@repo/shared";
import { and, eq, getDb, schema } from "../lib/db";
import {
  CACHE_INVALIDATION_CHANNELS,
  cacheKeys,
  configStorage,
  publishCacheInvalidation,
} from "../lib/storage";
import type { RoutableParserVariant } from "./router";

export interface ActiveExamCycleContext {
  examCycleId: string;
  parserProfileId: string;
  parserProfileVersion: number;
  profile: ParserProfileConfig;
  markingScheme: MarkingScheme;
  allowedHosts: string[];
  parseFailureThresholdPct: string;
  variants: RoutableParserVariant[];
}

const memoryFallbackOverrides = new Map<string, ActiveExamCycleContext>();

export function registerCycleContextForTesting(
  context: Omit<ActiveExamCycleContext, "variants"> & {
    variants?: RoutableParserVariant[];
  },
): void {
  const normalized = parserProfileConfigSchema.parse(
    normalizeLegacyParserProfile(context.profile),
  );
  const variants = context.variants ?? [
    {
      variantId: context.parserProfileId,
      profileId: context.parserProfileId,
      version: context.parserProfileVersion,
      variantKey: "default",
      label: "Default",
      strategyType: normalized.strategyType,
      priority: 100,
      enabled: true,
      fingerprint: normalized.fingerprint ?? {
        hostPatterns: [],
        requiredSelectors: [],
        forbiddenSelectors: [],
        textMarkers: [],
      },
      profile: normalized,
    },
  ];
  memoryFallbackOverrides.set(context.examCycleId, {
    ...context,
    profile: normalized,
    variants,
  });
}

export function clearCycleContextOverrides(): void {
  memoryFallbackOverrides.clear();
}

export async function getActiveExamCycleContext(
  examCycleId: string,
): Promise<ActiveExamCycleContext | null> {
  const key = cacheKeys.parserProfile(examCycleId);
  const cached = await configStorage.getItem<ActiveExamCycleContext>(key);
  if (cached) {
    const validProfile = parserProfileConfigSchema.safeParse(
      normalizeLegacyParserProfile(cached.profile),
    );
    if (validProfile.success && Array.isArray(cached.variants)) {
      return { ...cached, profile: validProfile.data };
    }
    await configStorage.removeItem(key);
  }

  const override = memoryFallbackOverrides.get(examCycleId);
  if (override) {
    const validated: ActiveExamCycleContext = {
      ...override,
      profile: parserProfileConfigSchema.parse(
        normalizeLegacyParserProfile(override.profile),
      ),
      markingScheme: markingSchemeSchema.parse(override.markingScheme),
    };
    await configStorage.setItem(key, validated);
    return validated;
  }

  const db = getDb();
  if (!db) return null;

  const [cycle] = await db
    .select()
    .from(schema.examCycles)
    .where(eq(schema.examCycles.id, examCycleId))
    .limit(1);

  if (!cycle) return null;

  const variantRows = await db
    .select({
      variant: schema.examCycleParserVariants,
      profile: schema.parserProfiles,
    })
    .from(schema.examCycleParserVariants)
    .innerJoin(
      schema.parserProfiles,
      eq(
        schema.examCycleParserVariants.activeParserProfileId,
        schema.parserProfiles.id,
      ),
    )
    .where(
      and(
        eq(schema.examCycleParserVariants.examCycleId, examCycleId),
        eq(schema.examCycleParserVariants.enabled, true),
      ),
    );

  const variants: RoutableParserVariant[] = variantRows
    .map(({ variant, profile }) => {
      const parsedProfile = parserProfileConfigSchema.parse(
        normalizeLegacyParserProfile(profile.profileJson),
      );
      return {
        variantId: variant.id,
        profileId: profile.id,
        version: profile.version,
        variantKey: variant.variantKey,
        label: variant.label,
        strategyType: profile.strategyType,
        priority: variant.priority,
        enabled: variant.enabled,
        fingerprint: profile.fingerprint ??
          parsedProfile.fingerprint ?? {
            hostPatterns: [],
            requiredSelectors: [],
            forbiddenSelectors: [],
            textMarkers: [],
          },
        profile: parsedProfile,
      };
    })
    .sort((a, b) => a.priority - b.priority || b.version - a.version);

  let primaryProfileId = variants[0]?.profileId ?? cycle.activeParserProfileId;
  let primaryVersion = variants[0]?.version ?? 1;
  let primaryProfile = variants[0]?.profile ?? null;

  if (!primaryProfile && cycle.activeParserProfileId) {
    const [profileRow] = await db
      .select()
      .from(schema.parserProfiles)
      .where(eq(schema.parserProfiles.id, cycle.activeParserProfileId))
      .limit(1);
    if (profileRow) {
      primaryProfileId = profileRow.id;
      primaryVersion = profileRow.version;
      primaryProfile = parserProfileConfigSchema.parse(
        normalizeLegacyParserProfile(profileRow.profileJson),
      );
      variants.push({
        variantId: profileRow.id,
        profileId: profileRow.id,
        version: profileRow.version,
        variantKey: profileRow.variantKey,
        label: `Default (${profileRow.strategyType})`,
        strategyType: profileRow.strategyType,
        priority: profileRow.priority,
        enabled: true,
        fingerprint: profileRow.fingerprint ??
          primaryProfile.fingerprint ?? {
            hostPatterns: [],
            requiredSelectors: [],
            forbiddenSelectors: [],
            textMarkers: [],
          },
        profile: primaryProfile,
      });
    }
  }

  if (!primaryProfile || !primaryProfileId) return null;

  const context: ActiveExamCycleContext = {
    examCycleId: cycle.id,
    parserProfileId: primaryProfileId,
    parserProfileVersion: primaryVersion,
    profile: primaryProfile,
    markingScheme: markingSchemeSchema.parse(cycle.markingScheme),
    allowedHosts: cycle.allowedHosts,
    parseFailureThresholdPct: cycle.parseFailureThresholdPct,
    variants,
  };

  await configStorage.setItem(key, context);
  return context;
}

export async function invalidateParserProfileCache(
  examCycleId: string,
): Promise<void> {
  await publishCacheInvalidation(
    CACHE_INVALIDATION_CHANNELS.parserProfile,
    examCycleId,
  );
}
