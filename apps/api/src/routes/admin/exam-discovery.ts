import {
  approveDiscoverySchema,
  type DiscoveryItemDto,
  type DiscoverySourceType,
  dismissDiscoverySchema,
  fastWatchDiscoverySchema,
  importDiscoveryUrlSchema,
  markDiscoverySeenSchema,
  normalizeTelegramChannelHandle,
  scanDiscoveryInputSchema,
  updateDiscoverySettingsSchema,
} from "@repo/shared";
import { Hono } from "hono";
import { defineHandler } from "hono/handler";
import { z } from "zod";
import {
  buildStatsSnapshot,
} from "../../analytics/aggregator/snapshot-builder";
import {
  getDiscoverySettings,
  persistDiscoveredItems,
  runExamDiscoveryScan,
} from "../../discovery/answer-keys/scheduler";
import { fetchManualDiscoveryUrl } from "../../discovery/sources/sources";
import { sha256Hex } from "../../lib/storage/capture-storage";
import {
  and,
  asc,
  desc,
  eq,
  getDb,
  inArray,
  isNull,
  schema,
  sql,
} from "../../lib/infra/db";
import {
  CACHE_INVALIDATION_CHANNELS,
  publishCacheInvalidation,
} from "../../lib/storage/cache";
import {
  type AuthVariables,
  getAuthUser,
  requireRole,
} from "../../middleware/rbac";
import { ensureCycleHasPrimaryFormula } from "../../normalization/runtime/auto-provision";

const RUNTIME_SETTINGS_ID = 1;

import { uuidParamSchema } from "../shared/params";

const listQuerySchema = z.object({
  status: z
    .enum(["NEW", "PENDING", "APPROVED", "DISMISSED", "ALL"])
    .default("NEW"),
});

function toDiscoveryItemDto(
  row: typeof schema.examDiscoveryItems.$inferSelect,
): DiscoveryItemDto {
  const sourceType: DiscoverySourceType =
    row.sourceType === "TELEGRAM_WEB" || row.sourceType === "MANUAL_URL"
      ? row.sourceType
      : "SARKARI_WEB";
  const status =
    row.status === "APPROVED" || row.status === "DISMISSED"
      ? row.status
      : "PENDING";

  return {
    id: row.id,
    sourceType,
    sourceUrl: row.sourceUrl,
    canonicalExamKey: row.canonicalExamKey,
    alsoSeenIn: row.alsoSeenIn ?? [],
    sourceRank: row.sourceRank,
    rawTitle: row.rawTitle,
    publishedAtSource: row.publishedAtSource
      ? row.publishedAtSource.toISOString()
      : null,
    seenAt: row.seenAt ? row.seenAt.toISOString() : null,
    officialLinks: row.officialLinks,
    detectedHosts: row.detectedHosts,
    suggestedPayload:
      row.suggestedPayload as DiscoveryItemDto["suggestedPayload"],
    duplicateCycleId: row.duplicateCycleId,
    status,
    createdCycleId: row.createdCycleId,
    reviewedBy: row.reviewedBy,
    reviewedAt: row.reviewedAt ? row.reviewedAt.toISOString() : null,
    dismissReason: row.dismissReason,
    createdAt: row.createdAt.toISOString(),
  };
}

export const adminExamDiscoveryRouter = new Hono<{ Variables: AuthVariables }>()
  .get(
    "/",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR"),
    defineHandler({ query: listQuerySchema })(async (c, { query }) => {
      c.header("Cache-Control", "no-store");
      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }

      const whereClause =
        query.status === "ALL"
          ? undefined
          : query.status === "NEW"
            ? and(
                eq(schema.examDiscoveryItems.status, "PENDING"),
                isNull(schema.examDiscoveryItems.seenAt),
              )
            : eq(schema.examDiscoveryItems.status, query.status);

      const [rows, countRows, settings] = await Promise.all([
        whereClause
          ? db
              .select()
              .from(schema.examDiscoveryItems)
              .where(whereClause)
              .orderBy(
                sql`${schema.examDiscoveryItems.publishedAtSource} desc nulls last`,
                asc(schema.examDiscoveryItems.sourceRank),
                desc(schema.examDiscoveryItems.createdAt),
              )
              .limit(100)
          : db
              .select()
              .from(schema.examDiscoveryItems)
              .orderBy(
                sql`${schema.examDiscoveryItems.publishedAtSource} desc nulls last`,
                asc(schema.examDiscoveryItems.sourceRank),
                desc(schema.examDiscoveryItems.createdAt),
              )
              .limit(100),
        db
          .select({
            newCount: sql<number>`count(*) filter (where ${schema.examDiscoveryItems.status} = 'PENDING' and ${schema.examDiscoveryItems.seenAt} is null)::int`,
            pendingCount: sql<number>`count(*) filter (where ${schema.examDiscoveryItems.status} = 'PENDING')::int`,
          })
          .from(schema.examDiscoveryItems),
        getDiscoverySettings(),
      ]);

      return c.json({
        items: rows.map(toDiscoveryItemDto),
        newCount: countRows[0]?.newCount ?? 0,
        pendingCount: countRows[0]?.pendingCount ?? 0,
        settings,
      });
    }),
  )
  .post(
    "/scan-now",
    requireRole("SUPER_ADMIN"),
    defineHandler({ json: scanDiscoveryInputSchema.optional() })(
      async (c, { json }) => {
        const db = getDb();
        if (!db) {
          return c.json({ error: "Database is not configured" }, 503);
        }

        const actor = getAuthUser(c);
        const requestId = c.res.headers.get("x-request-id") ?? null;
        const summary = await runExamDiscoveryScan({
          reason: "manual",
          deep: Boolean(json?.deep),
        });

        await db.insert(schema.auditLogs).values({
          actorUserId: actor.id,
          actorRole: "SUPER_ADMIN",
          action: "EXAM_DISCOVERY_RUN",
          targetType: "exam_discovery",
          targetId: json?.deep ? "manual-deep-scan" : "manual-scan",
          beforeJson: null,
          afterJson: summary as unknown as Record<string, unknown>,
          requestId,
        });

        const settings = await getDiscoverySettings();
        return c.json({ summary, settings });
      },
    ),
  )
  .post(
    "/mark-seen",
    requireRole("SUPER_ADMIN"),
    defineHandler({ json: markDiscoverySeenSchema })(async (c, { json }) => {
      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }

      const actor = getAuthUser(c);
      const requestId = c.res.headers.get("x-request-id") ?? null;
      const now = new Date();

      const updatedCount = await db.transaction(async (tx) => {
        const condition =
          json.ids && json.ids.length > 0
            ? and(
                inArray(schema.examDiscoveryItems.id, json.ids),
                isNull(schema.examDiscoveryItems.seenAt),
              )
            : and(
                eq(schema.examDiscoveryItems.status, "PENDING"),
                isNull(schema.examDiscoveryItems.seenAt),
              );

        const rows = await tx
          .update(schema.examDiscoveryItems)
          .set({ seenAt: now, updatedAt: now })
          .where(condition)
          .returning({ id: schema.examDiscoveryItems.id });

        if (rows.length > 0) {
          await tx.insert(schema.auditLogs).values({
            actorUserId: actor.id,
            actorRole: "SUPER_ADMIN",
            action: "EXAM_DISCOVERY_MARK_SEEN",
            targetType: "exam_discovery",
            targetId: json.ids?.length ? "selected" : "all-pending",
            beforeJson: null,
            afterJson: { markedCount: rows.length },
            requestId,
          });
        }

        return rows.length;
      });

      return c.json({ markedCount: updatedCount });
    }),
  )
  .post(
    "/fast-watch",
    requireRole("SUPER_ADMIN"),
    defineHandler({ json: fastWatchDiscoverySchema })(async (c, { json }) => {
      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }

      const actor = getAuthUser(c);
      const requestId = c.res.headers.get("x-request-id") ?? null;
      const minutes = json.durationMinutes;
      const active = minutes > 0;
      const until = active ? new Date(Date.now() + minutes * 60_000) : null;

      await db.transaction(async (tx) => {
        await tx
          .insert(schema.runtimeSettings)
          .values({
            id: RUNTIME_SETTINGS_ID,
            examDiscoveryScheduleMode: active ? "FAST_WATCH" : "AUTO_ADAPTIVE",
            examDiscoveryFastWatchUntil: until,
            updatedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: schema.runtimeSettings.id,
            set: {
              examDiscoveryScheduleMode: active
                ? "FAST_WATCH"
                : "AUTO_ADAPTIVE",
              examDiscoveryFastWatchUntil: until,
              updatedAt: new Date(),
            },
          });

        await tx.insert(schema.auditLogs).values({
          actorUserId: actor.id,
          actorRole: "SUPER_ADMIN",
          action: "EXAM_DISCOVERY_FAST_WATCH",
          targetType: "runtime_settings",
          targetId: String(RUNTIME_SETTINGS_ID),
          beforeJson: null,
          afterJson: {
            durationMinutes: minutes,
            fastWatchUntil: until?.toISOString() ?? null,
          },
          requestId,
        });
      });

      const settings = await getDiscoverySettings();
      return c.json({ settings });
    }),
  )
  .post(
    "/import-url",
    requireRole("SUPER_ADMIN"),
    defineHandler({ json: importDiscoveryUrlSchema })(async (c, { json }) => {
      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }

      const fetchRes = await fetchManualDiscoveryUrl(
        json.url,
        json.titleOverride,
      );
      if (fetchRes.kind !== "OK") {
        const message =
          fetchRes.kind === "NOT_MODIFIED"
            ? "Resource not modified"
            : fetchRes.reason;
        return c.json(
          {
            error: message,
            code:
              fetchRes.kind === "BLOCKED" ? "UPSTREAM_BLOCKED" : "FETCH_ERROR",
          },
          422,
        );
      }

      const { inserted } = await persistDiscoveredItems(
        [fetchRes.items],
        false,
      );
      const urlHash = sha256Hex(fetchRes.items.sourceUrl.trim());
      const [row] = await db
        .select()
        .from(schema.examDiscoveryItems)
        .where(eq(schema.examDiscoveryItems.sourceUrlSha256, urlHash))
        .limit(1);

      if (!row) {
        return c.json({ error: "Failed to persist imported URL" }, 500);
      }

      const actor = getAuthUser(c);
      const requestId = c.res.headers.get("x-request-id") ?? null;
      await db.insert(schema.auditLogs).values({
        actorUserId: actor.id,
        actorRole: "SUPER_ADMIN",
        action: "EXAM_DISCOVERY_IMPORT_URL",
        targetType: "exam_discovery_item",
        targetId: row.id,
        beforeJson: null,
        afterJson: {
          sourceUrl: row.sourceUrl,
          rawTitle: row.rawTitle,
          inserted: inserted > 0,
        },
        requestId,
      });

      return c.json(
        {
          item: toDiscoveryItemDto(row),
          inserted: inserted > 0,
        },
        inserted > 0 ? 201 : 200,
      );
    }),
  )
  .patch(
    "/settings",
    requireRole("SUPER_ADMIN"),
    defineHandler({ json: updateDiscoverySettingsSchema })(
      async (c, { json }) => {
        const db = getDb();
        if (!db) {
          return c.json({ error: "Database is not configured" }, 503);
        }

        let normalizedHandle: string | null | undefined;
        if (json.telegramHandle !== undefined) {
          const trimmed = json.telegramHandle?.trim() ?? "";
          if (!trimmed) {
            normalizedHandle = null;
          } else {
            const parsed = normalizeTelegramChannelHandle(trimmed);
            if (!parsed) {
              return c.json(
                {
                  error:
                    "Enter a valid public Telegram channel handle (e.g. SarkariResult2012 or https://t.me/SarkariResult2012).",
                },
                400,
              );
            }
            normalizedHandle = parsed;
          }
        }

        const actor = getAuthUser(c);
        const requestId = c.res.headers.get("x-request-id") ?? null;
        const before = await getDiscoverySettings();

        const nextConfig = json.scheduleConfig
          ? { ...before.scheduleConfig, ...json.scheduleConfig }
          : undefined;

        // Reset nextRunAt when schedule/strategy changes so updates take effect next tick,
        // while preserving ETag/Last-Modified/SHA-256 caches.
        const resetNextRun =
          json.sourceStrategy !== undefined ||
          json.scheduleMode !== undefined ||
          json.intervalMs !== undefined ||
          json.scheduleConfig !== undefined;
        const nextSourceStates = resetNextRun
          ? Object.fromEntries(
              Object.entries(before.sourceStates).map(([k, v]) => [
                k,
                v ? { ...v, nextRunAt: null } : v,
              ]),
            )
          : undefined;

        const patch = {
          ...(json.enabled !== undefined
            ? { examDiscoveryEnabled: json.enabled }
            : {}),
          ...(json.sourceStrategy !== undefined
            ? { examDiscoverySourceStrategy: json.sourceStrategy }
            : {}),
          ...(json.scheduleMode !== undefined
            ? {
                examDiscoveryScheduleMode: json.scheduleMode,
                ...(json.scheduleMode !== "FAST_WATCH"
                  ? { examDiscoveryFastWatchUntil: null }
                  : {}),
              }
            : {}),
          ...(json.intervalMs !== undefined
            ? { examDiscoveryIntervalMs: json.intervalMs }
            : {}),
          ...(json.sarkariUrl !== undefined
            ? { examDiscoverySarkariUrl: json.sarkariUrl.trim() }
            : {}),
          ...(json.sarkariRssUrl !== undefined
            ? { examDiscoverySarkariRssUrl: json.sarkariRssUrl.trim() }
            : {}),
          ...(normalizedHandle !== undefined
            ? { examDiscoveryTelegramHandle: normalizedHandle }
            : {}),
          ...(json.supportedOnly !== undefined
            ? { examDiscoverySupportedOnly: json.supportedOnly }
            : {}),
          ...(nextConfig !== undefined
            ? { examDiscoveryConfigJson: nextConfig }
            : {}),
          ...(nextSourceStates !== undefined
            ? { examDiscoverySourceStates: nextSourceStates }
            : {}),
          updatedAt: new Date(),
        };

        await db.transaction(async (tx) => {
          await tx
            .insert(schema.runtimeSettings)
            .values({ id: RUNTIME_SETTINGS_ID, ...patch })
            .onConflictDoUpdate({
              target: schema.runtimeSettings.id,
              set: patch,
            });

          await tx.insert(schema.auditLogs).values({
            actorUserId: actor.id,
            actorRole: "SUPER_ADMIN",
            action: "EXAM_DISCOVERY_SETTINGS_UPDATE",
            targetType: "runtime_settings",
            targetId: String(RUNTIME_SETTINGS_ID),
            beforeJson: {
              enabled: before.enabled,
              sourceStrategy: before.sourceStrategy,
              scheduleMode: before.scheduleMode,
              intervalMs: before.intervalMs,
              sarkariUrl: before.sarkariUrl,
              sarkariRssUrl: before.sarkariRssUrl,
              telegramHandle: before.telegramHandle,
              supportedOnly: before.supportedOnly,
            },
            afterJson: {
              enabled: json.enabled ?? before.enabled,
              sourceStrategy: json.sourceStrategy ?? before.sourceStrategy,
              scheduleMode: json.scheduleMode ?? before.scheduleMode,
              intervalMs: json.intervalMs ?? before.intervalMs,
              sarkariUrl: json.sarkariUrl?.trim() ?? before.sarkariUrl,
              sarkariRssUrl: json.sarkariRssUrl?.trim() ?? before.sarkariRssUrl,
              telegramHandle:
                normalizedHandle !== undefined
                  ? normalizedHandle
                  : before.telegramHandle,
              supportedOnly: json.supportedOnly ?? before.supportedOnly,
            },
            requestId,
          });
        });

        const settings = await getDiscoverySettings();
        return c.json({ settings });
      },
    ),
  )
  .post(
    "/:id/approve",
    requireRole("SUPER_ADMIN"),
    defineHandler({ json: approveDiscoverySchema })(async (c, { json }) => {
      const id = c.req.param("id");
      if (!id || !uuidParamSchema.safeParse(id).success) {
        return c.json({ error: "Invalid discovery item UUID" }, 400);
      }

      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }

      const actor = getAuthUser(c);
      const requestId = c.res.headers.get("x-request-id") ?? null;
      const now = new Date();

      try {
        const result = await db.transaction(async (tx) => {
          const [discoveryRow] = await tx
            .select()
            .from(schema.examDiscoveryItems)
            .where(eq(schema.examDiscoveryItems.id, id))
            .limit(1);

          if (!discoveryRow) {
            return { status: 404 as const, error: "Discovery item not found" };
          }
          if (discoveryRow.status === "APPROVED") {
            return {
              status: 409 as const,
              error: "This discovery item was already approved",
            };
          }

          let sourceProfile:
            | typeof schema.parserProfiles.$inferSelect
            | undefined;
          let assignNote = "";

          if (json.assignParser) {
            if (json.assignParser.source === "template") {
              const [tpl] = await tx
                .select()
                .from(schema.parserProfiles)
                .where(
                  and(
                    eq(schema.parserProfiles.id, json.assignParser.sourceId),
                    eq(schema.parserProfiles.isGlobalTemplate, true),
                  ),
                )
                .limit(1);
              if (!tpl) {
                return {
                  status: 404 as const,
                  error: "Selected global parser template not found",
                };
              }
              sourceProfile = tpl;
              assignNote = `Assigned from global template "${tpl.variantKey}" via auto-discovery approval`;
            } else {
              const [srcCycle] = await tx
                .select()
                .from(schema.examCycles)
                .where(eq(schema.examCycles.id, json.assignParser.sourceId))
                .limit(1);
              if (!srcCycle?.activeParserProfileId) {
                return {
                  status: 404 as const,
                  error:
                    "Selected source exam cycle has no active parser profile",
                };
              }
              const [srcProfile] = await tx
                .select()
                .from(schema.parserProfiles)
                .where(
                  eq(schema.parserProfiles.id, srcCycle.activeParserProfileId),
                )
                .limit(1);
              if (!srcProfile) {
                return {
                  status: 404 as const,
                  error: "Selected source cycle parser profile not found",
                };
              }
              sourceProfile = srcProfile;
              assignNote = `Assigned from cycle "${srcCycle.name}" (v${srcProfile.version}) via auto-discovery approval`;
            }
          } else if (json.parserTemplateKey) {
            const [tpl] = await tx
              .select()
              .from(schema.parserProfiles)
              .where(
                and(
                  eq(schema.parserProfiles.variantKey, json.parserTemplateKey),
                  eq(schema.parserProfiles.isGlobalTemplate, true),
                ),
              )
              .limit(1);
            if (tpl) {
              sourceProfile = tpl;
              assignNote = `Auto-assigned global template "${tpl.variantKey}" from discovered host`;
            }
          }

          const [createdCycle] = await tx
            .insert(schema.examCycles)
            .values({
              slug: json.slug,
              name: json.name,
              examBody: json.examBody,
              regionType: json.regionType,
              supportedLanguages: json.supportedLanguages,
              markingScheme: json.markingScheme,
              tieBreakerSequence: json.tieBreakerSequence,
              extraFieldsSchema: json.extraFieldsSchema,
              allowedHosts: json.allowedHosts,
              challengeFeeInr: json.challengeFeeInr ?? null,
              parseFailureThresholdPct: json.parseFailureThresholdPct,
              objectionThresholds: json.objectionThresholds ?? null,
              status: json.status,
              examStartAt: json.examStartAt ? new Date(json.examStartAt) : null,
              examEndAt: json.examEndAt ? new Date(json.examEndAt) : null,
            })
            .returning();

          if (!createdCycle) {
            return {
              status: 500 as const,
              error: "Failed to create exam cycle",
            };
          }

          let finalRow = createdCycle;
          let activeParserSummary: {
            id: string;
            version: number;
            variantKey: string;
            strategyType: (typeof schema.parserProfiles.$inferSelect)["strategyType"];
          } | null = null;

          if (sourceProfile) {
            const [insertedProfile] = await tx
              .insert(schema.parserProfiles)
              .values({
                examCycleId: createdCycle.id,
                version: 1,
                strategyType: sourceProfile.strategyType,
                variantKey: sourceProfile.variantKey,
                priority: sourceProfile.priority,
                isGlobalTemplate: false,
                fingerprint: sourceProfile.fingerprint,
                profileJson: sourceProfile.profileJson,
                checksum: sourceProfile.checksum,
                fixturePassCount: sourceProfile.fixturePassCount,
                fixtureTotalCount: sourceProfile.fixtureTotalCount,
                notes: assignNote,
                createdBy: actor.id,
              })
              .returning();

            if (insertedProfile) {
              const [updatedCycle] = await tx
                .update(schema.examCycles)
                .set({
                  activeParserProfileId: insertedProfile.id,
                  updatedAt: now,
                })
                .where(eq(schema.examCycles.id, createdCycle.id))
                .returning();
              if (updatedCycle) finalRow = updatedCycle;
              activeParserSummary = {
                id: insertedProfile.id,
                version: insertedProfile.version,
                variantKey: insertedProfile.variantKey,
                strategyType: insertedProfile.strategyType,
              };
            }
          }

          const autoNorm = await ensureCycleHasPrimaryFormula(
            tx,
            finalRow,
            actor.id,
            json.normalizationPresetKey ?? null,
          );
          if (autoNorm.formulaId) {
            finalRow = {
              ...finalRow,
              activeNormalizationFormulaId: autoNorm.formulaId,
            };
          }

          const [updatedItem] = await tx
            .update(schema.examDiscoveryItems)
            .set({
              status: "APPROVED",
              createdCycleId: finalRow.id,
              seenAt: discoveryRow.seenAt ?? now,
              reviewedBy: actor.id,
              reviewedAt: now,
              dismissReason: null,
              updatedAt: now,
            })
            .where(eq(schema.examDiscoveryItems.id, id))
            .returning();

          await tx.insert(schema.auditLogs).values({
            actorUserId: actor.id,
            actorRole: "SUPER_ADMIN",
            action: "EXAM_DISCOVERY_APPROVE",
            targetType: "exam_discovery_item",
            targetId: id,
            beforeJson: { status: discoveryRow.status },
            afterJson: {
              status: "APPROVED",
              createdCycleId: finalRow.id,
              slug: finalRow.slug,
              cycleStatus: finalRow.status,
              parserTemplateKey: activeParserSummary?.variantKey ?? null,
            },
            requestId,
          });

          return {
            status: 201 as const,
            item: updatedItem ? toDiscoveryItemDto(updatedItem) : null,
            examCycle: {
              ...finalRow,
              activeParserSummary,
              submissionCount: 0,
            },
          };
        });

        if (result.status !== 201) {
          return c.json({ error: result.error }, result.status);
        }

        await publishCacheInvalidation(
          CACHE_INVALIDATION_CHANNELS.parserProfile,
          result.examCycle.id,
        );
        if (result.examCycle.status === "ACTIVE") {
          void buildStatsSnapshot(result.examCycle.id, { force: true }).catch(
            () => undefined,
          );
        }

        return c.json({ item: result.item, examCycle: result.examCycle }, 201);
      } catch (err) {
        const pgErr = err as { code?: string };
        if (pgErr.code === "23505") {
          return c.json(
            {
              error:
                "An exam cycle with that slug already exists. Edit the slug before creating.",
            },
            409,
          );
        }
        throw err;
      }
    }),
  )
  .post(
    "/:id/dismiss",
    requireRole("SUPER_ADMIN"),
    defineHandler({ json: dismissDiscoverySchema })(async (c, { json }) => {
      const id = c.req.param("id");
      if (!id || !uuidParamSchema.safeParse(id).success) {
        return c.json({ error: "Invalid discovery item UUID" }, 400);
      }

      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }

      const actor = getAuthUser(c);
      const requestId = c.res.headers.get("x-request-id") ?? null;
      const now = new Date();

      const result = await db.transaction(async (tx) => {
        const [existing] = await tx
          .select()
          .from(schema.examDiscoveryItems)
          .where(eq(schema.examDiscoveryItems.id, id))
          .limit(1);

        if (!existing) {
          return { status: 404 as const, error: "Discovery item not found" };
        }
        if (existing.status === "APPROVED") {
          return {
            status: 409 as const,
            error: "Cannot dismiss an already approved discovery item",
          };
        }

        const [updated] = await tx
          .update(schema.examDiscoveryItems)
          .set({
            status: "DISMISSED",
            seenAt: existing.seenAt ?? now,
            reviewedBy: actor.id,
            reviewedAt: now,
            dismissReason: json.reason?.trim() || null,
            updatedAt: now,
          })
          .where(eq(schema.examDiscoveryItems.id, id))
          .returning();

        await tx.insert(schema.auditLogs).values({
          actorUserId: actor.id,
          actorRole: "SUPER_ADMIN",
          action: "EXAM_DISCOVERY_DISMISS",
          targetType: "exam_discovery_item",
          targetId: id,
          beforeJson: { status: existing.status },
          afterJson: {
            status: "DISMISSED",
            reason: json.reason?.trim() || null,
          },
          requestId,
        });

        return {
          status: 200 as const,
          item: updated ? toDiscoveryItemDto(updated) : null,
        };
      });

      if (result.status !== 200) {
        return c.json({ error: result.error }, result.status);
      }

      return c.json({ item: result.item });
    }),
  );
