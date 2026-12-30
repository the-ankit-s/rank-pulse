import { Hono } from "hono";
import { getParseFailureWindowStats } from "../../../ingestion/scoring/failure-tracker";
import { hostController } from "../../../ingestion/worker/controller";
import {
  and,
  desc,
  eq,
  getDb,
  inArray,
  schema,
  sql,
} from "../../../lib/infra/db";
import {
  type AuthVariables,
  getAuthUser,
  requireRole,
} from "../../../middleware/rbac";
import { fillHourlyVelocityBuckets } from "../../shared/overview-helpers";
import { uuidParamSchema } from "../../shared/params";

export const adminOverviewRouter = new Hono<{ Variables: AuthVariables }>()
  // --- Live Command Center Overview ---
  .get(
    "/overview/:examCycleId",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR", "SUPPORT"),
    async (c) => {
      const examCycleId = c.req.param("examCycleId");
      if (!uuidParamSchema.safeParse(examCycleId).success) {
        return c.json({ error: "Invalid examCycleId UUID" }, 400);
      }

      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }

      const actor = getAuthUser(c);
      const canSeeModeration =
        actor.role === "SUPER_ADMIN" || actor.role === "KEY_MODERATOR";

      const [cycle] = await db
        .select()
        .from(schema.examCycles)
        .where(eq(schema.examCycles.id, examCycleId))
        .limit(1);

      if (!cycle) {
        return c.json({ error: "Exam cycle not found" }, 404);
      }

      const [
        submissionCountsRows,
        velocityBucketsRows,
        parserRows,
        formulaRows,
        releaseRows,
        attendanceCountRows,
        vacancyCountRows,
        quarantinePendingCountRows,
        objectionsOpenCountRows,
        profileChangePendingCountRows,
        failedCapturesCountRows,
        queueCountRows,
        dlqCountRows,
        discoveryPendingCountRows,
        quarantinePreviewRows,
        objectionsPreviewRows,
        failedCapturesPreviewRows,
        profileChangesPreviewRows,
        registeredUsersCountRows,
        claims24hRows,
        blockedClaimsPreviewRows,
        recentAuditRows,
        parseWindow,
      ] = await Promise.all([
        db
          .select({
            activeCount: sql<number>`count(*) filter (where ${schema.submissions.isQuarantined} = false and ${schema.submissions.isPartial} = false)::int`,
            partialCount: sql<number>`count(*) filter (where ${schema.submissions.isPartial} = true)::int`,
            quarantinedCount: sql<number>`count(*) filter (where ${schema.submissions.isQuarantined} = true)::int`,
            claimedCount: sql<number>`count(*) filter (where ${schema.submissions.isPartial} = false and ${schema.submissions.userId} is not null)::int`,
            unclaimedCount: sql<number>`count(*) filter (where ${schema.submissions.isPartial} = false and ${schema.submissions.userId} is null)::int`,
            totalCount: sql<number>`count(*) filter (where ${schema.submissions.isPartial} = false)::int`,
            last5m: sql<number>`count(*) filter (where ${schema.submissions.isPartial} = false and ${schema.submissions.createdAt} >= now() - interval '5 minutes')::int`,
            last15m: sql<number>`count(*) filter (where ${schema.submissions.isPartial} = false and ${schema.submissions.createdAt} >= now() - interval '15 minutes')::int`,
          })
          .from(schema.submissions)
          .where(eq(schema.submissions.examCycleId, examCycleId)),
        db
          .select({
            hourIso: sql<string>`to_char(date_trunc('hour', ${schema.submissions.createdAt}) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:00:00"Z"')`,
            count: sql<number>`count(*)::int`,
          })
          .from(schema.submissions)
          .where(
            and(
              eq(schema.submissions.examCycleId, examCycleId),
              eq(schema.submissions.isPartial, false),
              sql`${schema.submissions.createdAt} >= date_trunc('hour', now()) - interval '11 hours'`,
            ),
          )
          .groupBy(sql`date_trunc('hour', ${schema.submissions.createdAt})`),
        cycle.activeParserProfileId
          ? db
              .select({
                id: schema.parserProfiles.id,
                version: schema.parserProfiles.version,
                fixturePassCount: schema.parserProfiles.fixturePassCount,
                fixtureTotalCount: schema.parserProfiles.fixtureTotalCount,
                createdAt: schema.parserProfiles.createdAt,
              })
              .from(schema.parserProfiles)
              .where(eq(schema.parserProfiles.id, cycle.activeParserProfileId))
              .limit(1)
          : Promise.resolve([]),
        cycle.activeNormalizationFormulaId
          ? db
              .select({
                id: schema.normalizationFormulas.id,
                version: schema.normalizationFormulas.version,
                presetName: schema.normalizationFormulas.presetName,
                goldenTestsPassed:
                  schema.normalizationFormulas.goldenTestsPassed,
                createdAt: schema.normalizationFormulas.createdAt,
              })
              .from(schema.normalizationFormulas)
              .where(
                eq(
                  schema.normalizationFormulas.id,
                  cycle.activeNormalizationFormulaId,
                ),
              )
              .limit(1)
          : Promise.resolve([]),
        cycle.activeAnswerKeyReleaseId
          ? db
              .select({
                id: schema.answerKeyReleases.id,
                version: schema.answerKeyReleases.version,
                stage: schema.answerKeyReleases.stage,
                status: schema.answerKeyReleases.status,
              })
              .from(schema.answerKeyReleases)
              .where(
                eq(schema.answerKeyReleases.id, cycle.activeAnswerKeyReleaseId),
              )
              .limit(1)
          : Promise.resolve([]),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(schema.expectedAttendance)
          .where(eq(schema.expectedAttendance.examCycleId, examCycleId)),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(schema.postVacancies)
          .where(eq(schema.postVacancies.examCycleId, examCycleId)),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(schema.quarantine)
          .where(
            and(
              eq(schema.quarantine.examCycleId, examCycleId),
              inArray(schema.quarantine.status, ["PENDING", "ESCALATED"]),
            ),
          ),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(schema.objectionReviews)
          .where(
            and(
              eq(schema.objectionReviews.examCycleId, examCycleId),
              eq(schema.objectionReviews.decision, "OPEN"),
            ),
          ),
        canSeeModeration
          ? db
              .select({ count: sql<number>`count(*)::int` })
              .from(schema.profileChangeRequests)
              .where(
                and(
                  eq(schema.profileChangeRequests.examCycleId, examCycleId),
                  eq(schema.profileChangeRequests.status, "PENDING"),
                ),
              )
          : Promise.resolve([{ count: 0 }]),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(schema.quarantine)
          .where(
            and(
              eq(schema.quarantine.examCycleId, examCycleId),
              eq(schema.quarantine.reason, "PARSE_FAILURE_CAPTURE"),
              inArray(schema.quarantine.status, ["PENDING", "ESCALATED"]),
            ),
          ),
        canSeeModeration
          ? db
              .select({
                activeCount: sql<number>`count(*) filter (where ${schema.fetchJobs.status} in ('QUEUED', 'FETCHING', 'REQUEUED'))::int`,
                failedCount: sql<number>`count(*) filter (where ${schema.fetchJobs.status} = 'FAILED')::int`,
              })
              .from(schema.fetchJobs)
              .where(eq(schema.fetchJobs.examCycleId, examCycleId))
          : Promise.resolve([{ activeCount: 0, failedCount: 0 }]),
        canSeeModeration
          ? db
              .select({ count: sql<number>`count(*)::int` })
              .from(schema.deadLetterJobs)
              .where(
                and(
                  eq(schema.deadLetterJobs.examCycleId, examCycleId),
                  eq(schema.deadLetterJobs.status, "OPEN"),
                ),
              )
          : Promise.resolve([{ count: 0 }]),
        canSeeModeration
          ? db
              .select({
                pendingCount: sql<number>`count(*) filter (where ${schema.examDiscoveryItems.status} = 'PENDING')::int`,
                newCount: sql<number>`count(*) filter (where ${schema.examDiscoveryItems.status} = 'PENDING' and ${schema.examDiscoveryItems.seenAt} is null)::int`,
              })
              .from(schema.examDiscoveryItems)
          : Promise.resolve([{ pendingCount: 0, newCount: 0 }]),
        canSeeModeration
          ? db
              .select({
                id: schema.quarantine.id,
                rollNumber: schema.quarantine.rollNumber,
                reason: schema.quarantine.reason,
                status: schema.quarantine.status,
                createdAt: schema.quarantine.createdAt,
              })
              .from(schema.quarantine)
              .where(
                and(
                  eq(schema.quarantine.examCycleId, examCycleId),
                  inArray(schema.quarantine.status, ["PENDING", "ESCALATED"]),
                ),
              )
              .orderBy(desc(schema.quarantine.createdAt))
              .limit(5)
          : Promise.resolve([]),
        canSeeModeration
          ? db
              .select({
                id: schema.objectionReviews.id,
                shiftKey: schema.objectionReviews.shiftKey,
                questionId: schema.objectionReviews.questionId,
                decision: schema.objectionReviews.decision,
                pinnedNote: schema.objectionReviews.pinnedNote,
                updatedAt: schema.objectionReviews.updatedAt,
              })
              .from(schema.objectionReviews)
              .where(
                and(
                  eq(schema.objectionReviews.examCycleId, examCycleId),
                  eq(schema.objectionReviews.decision, "OPEN"),
                ),
              )
              .orderBy(desc(schema.objectionReviews.updatedAt))
              .limit(5)
          : Promise.resolve([]),
        canSeeModeration
          ? db
              .select({
                id: schema.quarantine.id,
                rollNumber: schema.quarantine.rollNumber,
                reason: schema.quarantine.reason,
                status: schema.quarantine.status,
                createdAt: schema.quarantine.createdAt,
              })
              .from(schema.quarantine)
              .where(
                and(
                  eq(schema.quarantine.examCycleId, examCycleId),
                  eq(schema.quarantine.reason, "PARSE_FAILURE_CAPTURE"),
                  inArray(schema.quarantine.status, ["PENDING", "ESCALATED"]),
                ),
              )
              .orderBy(desc(schema.quarantine.createdAt))
              .limit(5)
          : Promise.resolve([]),
        canSeeModeration
          ? db
              .select({
                id: schema.profileChangeRequests.id,
                submissionId: schema.profileChangeRequests.submissionId,
                rollNumber: schema.profileChangeRequests.rollNumber,
                reasonNote: schema.profileChangeRequests.reasonNote,
                createdAt: schema.profileChangeRequests.createdAt,
              })
              .from(schema.profileChangeRequests)
              .where(
                and(
                  eq(schema.profileChangeRequests.examCycleId, examCycleId),
                  eq(schema.profileChangeRequests.status, "PENDING"),
                ),
              )
              .orderBy(desc(schema.profileChangeRequests.createdAt))
              .limit(5)
          : Promise.resolve([]),
        db.select({ count: sql<number>`count(*)::int` }).from(schema.user),
        db
          .select({
            claims24hCount: sql<number>`count(*) filter (where ${schema.auditLogs.action} in ('USER_CLAIMED_SUBMISSION', 'USER_AUTO_CLAIMED_SUBMISSION'))::int`,
            blockedClaims24hCount: sql<number>`count(*) filter (where ${schema.auditLogs.action} = 'USER_CLAIM_BLOCKED_SUSPICIOUS')::int`,
          })
          .from(schema.auditLogs)
          .where(
            sql`${schema.auditLogs.createdAt} >= now() - interval '24 hours'`,
          ),
        db
          .select({
            id: schema.auditLogs.id,
            actorEmail: schema.user.email,
            targetId: schema.auditLogs.targetId,
            afterJson: schema.auditLogs.afterJson,
            createdAt: schema.auditLogs.createdAt,
          })
          .from(schema.auditLogs)
          .leftJoin(
            schema.user,
            eq(schema.auditLogs.actorUserId, schema.user.id),
          )
          .where(eq(schema.auditLogs.action, "USER_CLAIM_BLOCKED_SUSPICIOUS"))
          .orderBy(desc(schema.auditLogs.createdAt))
          .limit(5),
        db
          .select({
            id: schema.auditLogs.id,
            actorUserId: schema.auditLogs.actorUserId,
            actorRole: schema.auditLogs.actorRole,
            action: schema.auditLogs.action,
            targetType: schema.auditLogs.targetType,
            targetId: schema.auditLogs.targetId,
            createdAt: schema.auditLogs.createdAt,
          })
          .from(schema.auditLogs)
          .orderBy(desc(schema.auditLogs.createdAt))
          .limit(6),
        getParseFailureWindowStats({
          examCycleId,
          thresholdPct: cycle.parseFailureThresholdPct,
        }),
      ]);

      const rawCounts = submissionCountsRows[0] ?? {
        activeCount: 0,
        partialCount: 0,
        quarantinedCount: 0,
        claimedCount: 0,
        unclaimedCount: 0,
        totalCount: 0,
        last5m: 0,
        last15m: 0,
      };
      const submissionCounts = {
        activeCount: rawCounts.activeCount,
        partialCount: rawCounts.partialCount,
        quarantinedCount: rawCounts.quarantinedCount,
        claimedCount: rawCounts.claimedCount,
        unclaimedCount: rawCounts.unclaimedCount,
        totalCount: rawCounts.totalCount,
      };
      const registeredUsersCount = registeredUsersCountRows[0]?.count ?? 0;
      const claims24hCount = claims24hRows[0]?.claims24hCount ?? 0;
      const blockedClaims24hCount =
        claims24hRows[0]?.blockedClaims24hCount ?? 0;
      const blockedClaimsPreview = blockedClaimsPreviewRows.map((row) => {
        const after = (row.afterJson ?? {}) as Record<string, unknown>;
        return {
          id: row.id,
          actorEmail: row.actorEmail ?? null,
          targetId: row.targetId,
          riskScore:
            typeof after.riskScore === "number" ? after.riskScore : null,
          riskSignals: Array.isArray(after.riskSignals)
            ? after.riskSignals.filter(
                (s): s is string => typeof s === "string",
              )
            : [],
          source:
            typeof after.source === "string"
              ? after.source
              : typeof after.claimMethod === "string"
                ? after.claimMethod
                : null,
          createdAt: row.createdAt.toISOString(),
        };
      });
      const velocityBuckets = fillHourlyVelocityBuckets(
        velocityBucketsRows,
        Date.now(),
        12,
      );
      const last12hTotal = velocityBuckets.reduce((acc, b) => acc + b.count, 0);
      const quarantinePendingCount = quarantinePendingCountRows[0]?.count ?? 0;
      const objectionsOpenCount = objectionsOpenCountRows[0]?.count ?? 0;
      const profileChangePendingCount =
        profileChangePendingCountRows[0]?.count ?? 0;
      const failedCapturesCount = failedCapturesCountRows[0]?.count ?? 0;
      const queueActiveCount = queueCountRows[0]?.activeCount ?? 0;
      const queueFailedCount = queueCountRows[0]?.failedCount ?? 0;
      const dlqOpenCount = dlqCountRows[0]?.count ?? 0;
      const discoveryPendingCount =
        discoveryPendingCountRows[0]?.pendingCount ?? 0;
      const discoveryNewCount = discoveryPendingCountRows[0]?.newCount ?? 0;
      const openBreakersCount = canSeeModeration
        ? hostController.getSnapshots().filter((h) => h.breakerState === "OPEN")
            .length
        : 0;

      return c.json({
        examCycleId,
        rankRefreshAt: cycle.rankRefreshAt?.toISOString() ?? null,
        parseFailureThresholdPct: cycle.parseFailureThresholdPct,
        submissions: submissionCounts,
        velocity: {
          last5m: rawCounts.last5m,
          last15m: rawCounts.last15m,
          last12hTotal,
          buckets: velocityBuckets,
        },
        parseWindow,
        readiness: {
          activeParserProfile: parserRows[0] ?? null,
          activeNormalizationFormula: formulaRows[0] ?? null,
          activeAnswerKeyRelease: releaseRows[0] ?? null,
          attendanceRowCount: attendanceCountRows[0]?.count ?? 0,
          vacancyRowCount: vacancyCountRows[0]?.count ?? 0,
        },
        counts: {
          quarantinePendingCount,
          objectionsOpenCount,
          profileChangePendingCount,
          failedCapturesCount,
          pendingModerationTotal:
            quarantinePendingCount +
            objectionsOpenCount +
            profileChangePendingCount,
          queueActiveCount,
          queueFailedCount,
          dlqOpenCount,
          discoveryPendingCount,
          discoveryNewCount,
          openBreakersCount,
          registeredUsersCount,
          claims24hCount,
          blockedClaims24hCount,
        },
        needsAttention: {
          quarantine: quarantinePreviewRows,
          objections: objectionsPreviewRows,
          failedCaptures: failedCapturesPreviewRows,
          profileChanges: profileChangesPreviewRows,
          blockedClaims: blockedClaimsPreview,
        },
        recentAuditLogs: recentAuditRows,
      });
    },
  );
