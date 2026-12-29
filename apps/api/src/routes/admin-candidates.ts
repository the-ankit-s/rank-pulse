import {
  type AdminRole,
  type CandidateExplorerFilter,
  type CandidateExplorerRow,
  type CandidateExplorerSummary,
  type CandidateInspectQuestion,
  type CandidateInspectSnapshot,
  type CandidateRescoreResult,
  type CandidateSort,
  candidateBulkActionSchema,
  candidateExplorerQuerySchema,
  candidatePasscodeResetSchema,
  candidateProfileUpdateSchema,
  candidateQuarantineToggleSchema,
  candidateTagUpdateSchema,
  formatDecimal,
  type ParsedQuestion,
  parseDecimal,
  profileChangeResolveSchema,
  stripUntrustedHtmlForPreview,
} from "@repo/shared";
import { Hono } from "hono";
import { defineHandler } from "hono/handler";
import { z } from "zod";
import { getOrLoadStatsSnapshot } from "../analytics/aggregator";
import { env } from "../env";
import { scoreParsedQuestions } from "../ingestion/scoring";
import { readUnstrippedCapture, sha256Hex } from "../lib/capture-storage";
import { and, desc, eq, getDb, inArray, or, schema, sql } from "../lib/db";
import { shiftSubmissionHistogramBucket } from "../lib/histogram-shift";
import {
  CACHE_INVALIDATION_CHANNELS,
  publishCacheInvalidation,
} from "../lib/storage";
import {
  type AuthVariables,
  getAuthUser,
  requireRole,
} from "../middleware/rbac";
import { parseMultiPartResponseSheets } from "../parser/engine";
import { getActiveExamCycleContext } from "../parser/profile-cache";

const uuidParamSchema = z.uuid();

function toAdminRole(role: string): AdminRole {
  if (
    role === "SUPER_ADMIN" ||
    role === "KEY_MODERATOR" ||
    role === "SUPPORT"
  ) {
    return role;
  }
  return "SUPPORT";
}

export interface ExplorerCursorPayload {
  sort: CandidateSort;
  v: string | null;
  id: string;
}

export function encodeExplorerCursor(payload: ExplorerCursorPayload): string {
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
}

export function decodeExplorerCursor(
  raw: string | undefined,
  expectedSort: CandidateSort,
): ExplorerCursorPayload | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(
      Buffer.from(raw, "base64url").toString("utf8"),
    );
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }
    const obj = parsed as Record<string, unknown>;
    if (obj.sort !== expectedSort) return null;
    if (
      typeof obj.id !== "string" ||
      !uuidParamSchema.safeParse(obj.id).success
    ) {
      return null;
    }
    if (obj.v !== null && typeof obj.v !== "string") return null;
    return {
      sort: expectedSort,
      v: obj.v,
      id: obj.id,
    };
  } catch {
    return null;
  }
}

export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  let str = String(value);
  // Mitigate spreadsheet formula injection (CWE-1236)
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function escapeLikePattern(raw: string): string {
  return raw.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_");
}

function buildExplorerWhereSql(filter: CandidateExplorerFilter) {
  const parts = [sql`s.exam_cycle_id = ${filter.examCycleId}::uuid`];

  if (filter.q && filter.q.trim().length > 0) {
    const pattern = `%${escapeLikePattern(filter.q.trim())}%`;
    parts.push(
      sql`(s.roll_number ILIKE ${pattern} ESCAPE '\\' OR s.candidate_name ILIKE ${pattern} ESCAPE '\\' OR COALESCE(s.venue, '') ILIKE ${pattern} ESCAPE '\\' OR s.id::text ILIKE ${pattern} ESCAPE '\\')`,
    );
  }
  if (filter.shiftKey) {
    parts.push(sql`s.shift_key = ${filter.shiftKey}`);
  }
  if (filter.verticalCategory) {
    parts.push(sql`s.vertical_category = ${filter.verticalCategory}`);
  }
  if (filter.horizontalCategory) {
    parts.push(sql`s.horizontal_category = ${filter.horizontalCategory}`);
  }
  if (filter.gender) {
    parts.push(sql`s.gender = ${filter.gender}`);
  }
  if (filter.regionCode) {
    parts.push(sql`s.region_code = ${filter.regionCode}`);
  }
  if (filter.paperLanguage) {
    parts.push(sql`s.paper_language = ${filter.paperLanguage}`);
  }
  if (filter.status === "ACTIVE") {
    parts.push(sql`s.is_quarantined = false AND s.is_partial = false`);
  } else if (filter.status === "PARTIAL") {
    parts.push(sql`s.is_partial = true`);
  } else if (filter.status === "QUARANTINED") {
    parts.push(sql`s.is_quarantined = true`);
  }
  if (filter.sourceType) {
    parts.push(sql`s.source_type = ${filter.sourceType}`);
  }
  if (filter.minRawScore !== undefined) {
    parts.push(sql`ls.raw_score >= ${filter.minRawScore}::numeric(12,5)`);
  }
  if (filter.maxRawScore !== undefined) {
    parts.push(sql`ls.raw_score <= ${filter.maxRawScore}::numeric(12,5)`);
  }
  if (filter.hasFinalDiff === true) {
    parts.push(
      sql`((ls.snapshot_stage IN ('REVISED', 'FINAL') AND ts.raw_score IS NOT NULL AND ls.raw_score <> ts.raw_score) OR EXISTS (SELECT 1 FROM question_score_diffs qd WHERE qd.submission_id = s.id))`,
    );
  } else if (filter.hasFinalDiff === false) {
    parts.push(
      sql`NOT ((ls.snapshot_stage IN ('REVISED', 'FINAL') AND ts.raw_score IS NOT NULL AND ls.raw_score <> ts.raw_score) OR EXISTS (SELECT 1 FROM question_score_diffs qd WHERE qd.submission_id = s.id))`,
    );
  }

  return sql.join(parts, sql` AND `);
}

function buildCursorPredicateSql(
  sort: CandidateSort,
  cursor: ExplorerCursorPayload | null,
) {
  if (!cursor) return sql`TRUE`;

  if (sort === "newest") {
    if (!cursor.v) return sql`TRUE`;
    return sql`(s.created_at, s.id) < (${cursor.v}::timestamptz, ${cursor.id}::uuid)`;
  }

  const expr =
    sort === "raw_desc" || sort === "raw_asc"
      ? sql`ls.raw_score`
      : sort === "normalized_desc"
        ? sql`ls.normalized_score`
        : sql`ls.accuracy_pct`;

  const isAsc = sort === "raw_asc" || sort === "accuracy_asc";

  if (cursor.v === null) {
    return sql`(${expr} IS NULL AND s.id < ${cursor.id}::uuid)`;
  }

  const cmp = isAsc ? sql`>` : sql`<`;
  return sql`((${expr} IS NOT NULL AND (${expr} ${cmp} ${cursor.v}::numeric(12,5) OR (${expr} = ${cursor.v}::numeric(12,5) AND s.id < ${cursor.id}::uuid))) OR ${expr} IS NULL)`;
}

function buildOrderBySql(sort: CandidateSort) {
  switch (sort) {
    case "raw_desc":
      return sql`ls.raw_score DESC NULLS LAST, s.id DESC`;
    case "raw_asc":
      return sql`ls.raw_score ASC NULLS LAST, s.id DESC`;
    case "normalized_desc":
      return sql`ls.normalized_score DESC NULLS LAST, s.id DESC`;
    case "accuracy_asc":
      return sql`ls.accuracy_pct ASC NULLS LAST, s.id DESC`;
    default:
      return sql`s.created_at DESC, s.id DESC`;
  }
}

interface RawExplorerDbRow {
  id: string;
  exam_cycle_id: string;
  roll_number: string;
  candidate_name: string;
  dob: Date | string | null;
  exam_date: Date | string | null;
  exam_time: string | null;
  shift_key: string;
  venue: string | null;
  exam_subject: string | null;
  vertical_category: string;
  horizontal_category: string;
  gender: string;
  region_code: string | null;
  paper_language: string;
  extra_fields: Record<string, unknown> | null;
  source_type: "URL" | "HTML_UPLOAD" | "MANUAL";
  source_url: string | null;
  is_quarantined: boolean;
  is_partial: boolean;
  partial_progress: {
    loadedParts: number;
    totalParts: number;
    loadedSections: string[];
    pendingSections: string[];
  } | null;
  has_passcode: boolean;
  has_html_capture: boolean;
  matched_strategy_type: string;
  parser_version: number | null;
  parser_variant_key: string | null;
  raw_score: string | null;
  normalized_score: string | null;
  bonus_marks: string | null;
  accuracy_pct: string | null;
  right_count: number | null;
  wrong_count: number | null;
  unattempted_count: number | null;
  snapshot_stage: string | null;
  snapshot_version: number | null;
  final_diff: string | null;
  created_at: Date | string;
  updated_at: Date | string;
  created_at_cursor: string;
}

function toIso(val: Date | string | null): string | null {
  if (!val) return null;
  return val instanceof Date ? val.toISOString() : new Date(val).toISOString();
}

function mapExplorerRow(row: RawExplorerDbRow): CandidateExplorerRow {
  return {
    id: row.id,
    examCycleId: row.exam_cycle_id,
    rollNumber: row.roll_number,
    candidateName: row.candidate_name,
    dob: toIso(row.dob),
    examDate: toIso(row.exam_date),
    examTime: row.exam_time,
    shiftKey: row.shift_key,
    venue: row.venue,
    examSubject: row.exam_subject,
    verticalCategory: row.vertical_category,
    horizontalCategory: row.horizontal_category,
    gender: row.gender,
    regionCode: row.region_code,
    paperLanguage: row.paper_language,
    extraFields: row.extra_fields ?? {},
    sourceType: row.source_type,
    sourceUrl: row.source_url,
    isQuarantined: row.is_quarantined,
    isPartial: row.is_partial,
    partialProgress: row.partial_progress ?? null,
    hasPasscode: row.has_passcode,
    hasHtmlCapture: row.has_html_capture,
    matchedStrategyType: row.matched_strategy_type,
    parserVersion: row.parser_version,
    parserVariantKey: row.parser_variant_key,
    rawScore: row.raw_score,
    normalizedScore: row.normalized_score,
    bonusMarks: row.bonus_marks,
    accuracyPct: row.accuracy_pct,
    rightCount: row.right_count,
    wrongCount: row.wrong_count,
    unattemptedCount: row.unattempted_count,
    snapshotStage: row.snapshot_stage,
    snapshotVersion: row.snapshot_version,
    finalDiff: row.final_diff,
    createdAt: toIso(row.created_at) ?? new Date().toISOString(),
    updatedAt: toIso(row.updated_at) ?? new Date().toISOString(),
  };
}

function cursorValueForRow(
  sort: CandidateSort,
  row: RawExplorerDbRow,
): string | null {
  switch (sort) {
    case "raw_desc":
    case "raw_asc":
      return row.raw_score;
    case "normalized_desc":
      return row.normalized_score;
    case "accuracy_asc":
      return row.accuracy_pct;
    default:
      return row.created_at_cursor;
  }
}

async function queryExplorerRows(params: {
  filter: CandidateExplorerFilter;
  sort: CandidateSort;
  cursor: ExplorerCursorPayload | null;
  limit: number;
}): Promise<RawExplorerDbRow[]> {
  const db = getDb();
  if (!db) throw new Error("Database is not configured");

  const whereSql = buildExplorerWhereSql(params.filter);
  const cursorSql = buildCursorPredicateSql(params.sort, params.cursor);
  const orderBySql = buildOrderBySql(params.sort);

  // Fast path: when sorting by newest with no score/diff predicates, paginate submissions via index FIRST
  // and LATERAL-join only the returned page (turns ~858ms 300k DISTINCT ON sort into ~0.6ms).
  const canUseFastNewestPath =
    params.sort === "newest" &&
    params.filter.minRawScore === undefined &&
    params.filter.maxRawScore === undefined &&
    params.filter.hasFinalDiff === undefined;

  if (canUseFastNewestPath) {
    const fastResult = await db.execute(sql`
      SELECT
        s.id,
        s.exam_cycle_id,
        s.roll_number,
        s.candidate_name,
        s.dob,
        s.exam_date,
        s.exam_time,
        s.shift_key,
        s.venue,
        s.exam_subject,
        s.vertical_category,
        s.horizontal_category,
        s.gender,
        s.region_code,
        s.paper_language,
        s.extra_fields,
        s.source_type,
        s.source_url,
        s.is_quarantined,
        s.is_partial,
        s.partial_progress,
        (s.password_hash IS NOT NULL) AS has_passcode,
        (s.raw_html_storage_key IS NOT NULL) AS has_html_capture,
        s.matched_strategy_type,
        pp.version AS parser_version,
        pp.variant_key AS parser_variant_key,
        ls.raw_score::text AS raw_score,
        ls.normalized_score::text AS normalized_score,
        ls.bonus_marks::text AS bonus_marks,
        ls.accuracy_pct::text AS accuracy_pct,
        ls.right_count,
        ls.wrong_count,
        ls.unattempted_count,
        ls.snapshot_stage,
        ls.version AS snapshot_version,
        CASE
          WHEN ls.snapshot_stage IN ('REVISED', 'FINAL') AND ts.raw_score IS NOT NULL
            THEN (ls.raw_score - ts.raw_score)::numeric(12,5)::text
          ELSE NULL
        END AS final_diff,
        s.created_at,
        s.updated_at,
        to_char(s.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created_at_cursor
      FROM (
        SELECT s.*
        FROM submissions s
        WHERE ${whereSql} AND ${cursorSql}
        ORDER BY s.created_at DESC, s.id DESC
        LIMIT ${params.limit}
      ) s
      LEFT JOIN LATERAL (
        SELECT
          version,
          snapshot_stage,
          raw_score,
          normalized_score,
          bonus_marks,
          accuracy_pct,
          right_count,
          wrong_count,
          unattempted_count
        FROM score_snapshots ss
        WHERE ss.exam_cycle_id = s.exam_cycle_id AND ss.submission_id = s.id
        ORDER BY ss.version DESC
        LIMIT 1
      ) ls ON TRUE
      LEFT JOIN LATERAL (
        SELECT raw_score
        FROM score_snapshots ss
        WHERE ls.snapshot_stage IN ('REVISED', 'FINAL')
          AND ss.exam_cycle_id = s.exam_cycle_id
          AND ss.submission_id = s.id
          AND ss.snapshot_stage = 'TENTATIVE'
        ORDER BY ss.version ASC
        LIMIT 1
      ) ts ON TRUE
      LEFT JOIN parser_profiles pp ON pp.id = COALESCE(s.matched_parser_profile_id, s.parser_profile_id)
      ORDER BY s.created_at DESC, s.id DESC
    `);
    return Array.from(fastResult) as unknown as RawExplorerDbRow[];
  }

  const result = await db.execute(sql`
    WITH latest_snap AS (
      SELECT DISTINCT ON (submission_id)
        submission_id,
        version,
        snapshot_stage,
        raw_score,
        normalized_score,
        bonus_marks,
        accuracy_pct,
        right_count,
        wrong_count,
        unattempted_count
      FROM score_snapshots
      WHERE exam_cycle_id = ${params.filter.examCycleId}::uuid
      ORDER BY submission_id, version DESC
    ),
    tent_snap AS (
      SELECT DISTINCT ON (submission_id)
        submission_id,
        raw_score
      FROM score_snapshots
      WHERE exam_cycle_id = ${params.filter.examCycleId}::uuid
        AND snapshot_stage = 'TENTATIVE'
      ORDER BY submission_id, version ASC
    )
    SELECT
      s.id,
      s.exam_cycle_id,
      s.roll_number,
      s.candidate_name,
      s.dob,
      s.exam_date,
      s.exam_time,
      s.shift_key,
      s.venue,
      s.exam_subject,
      s.vertical_category,
      s.horizontal_category,
      s.gender,
      s.region_code,
      s.paper_language,
      s.extra_fields,
      s.source_type,
      s.source_url,
      s.is_quarantined,
      s.is_partial,
      s.partial_progress,
      (s.password_hash IS NOT NULL) AS has_passcode,
      (s.raw_html_storage_key IS NOT NULL) AS has_html_capture,
      s.matched_strategy_type,
      pp.version AS parser_version,
      pp.variant_key AS parser_variant_key,
      ls.raw_score::text AS raw_score,
      ls.normalized_score::text AS normalized_score,
      ls.bonus_marks::text AS bonus_marks,
      ls.accuracy_pct::text AS accuracy_pct,
      ls.right_count,
      ls.wrong_count,
      ls.unattempted_count,
      ls.snapshot_stage,
      ls.version AS snapshot_version,
      CASE
        WHEN ls.snapshot_stage IN ('REVISED', 'FINAL') AND ts.raw_score IS NOT NULL
          THEN (ls.raw_score - ts.raw_score)::numeric(12,5)::text
        ELSE NULL
      END AS final_diff,
      s.created_at,
      s.updated_at,
      to_char(s.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created_at_cursor
    FROM submissions s
    LEFT JOIN latest_snap ls ON ls.submission_id = s.id
    LEFT JOIN tent_snap ts ON ts.submission_id = s.id
    LEFT JOIN parser_profiles pp ON pp.id = COALESCE(s.matched_parser_profile_id, s.parser_profile_id)
    WHERE ${whereSql} AND ${cursorSql}
    ORDER BY ${orderBySql}
    LIMIT ${params.limit}
  `);

  return Array.from(result) as unknown as RawExplorerDbRow[];
}

async function queryExplorerSummary(
  filter: CandidateExplorerFilter,
): Promise<CandidateExplorerSummary> {
  const db = getDb();
  if (!db) throw new Error("Database is not configured");

  const whereSql = buildExplorerWhereSql(filter);
  const hasScoreOrDiffFilter =
    filter.minRawScore !== undefined ||
    filter.maxRawScore !== undefined ||
    filter.hasFinalDiff !== undefined;
  const hasAnySubFilter =
    Boolean(filter.q?.trim()) ||
    Boolean(filter.shiftKey) ||
    Boolean(filter.verticalCategory) ||
    Boolean(filter.horizontalCategory) ||
    Boolean(filter.gender) ||
    Boolean(filter.regionCode) ||
    Boolean(filter.paperLanguage) ||
    Boolean(filter.status) ||
    Boolean(filter.sourceType);

  // Fast path: skip scanning 300k+ score_snapshots when no score/diff filters are active.
  if (!hasScoreOrDiffFilter && !hasAnySubFilter) {
    const [countsRows, snap] = await Promise.all([
      db.execute(sql`
        SELECT
          count(*)::int AS total_matched,
          count(*) FILTER (WHERE s.is_quarantined = false AND s.is_partial = false)::int AS active_count,
          count(*) FILTER (WHERE s.is_partial = true)::int AS partial_count,
          count(*) FILTER (WHERE s.is_quarantined = true)::int AS quarantined_count,
          count(*) FILTER (WHERE s.source_type = 'URL')::int AS url_count,
          count(*) FILTER (WHERE s.source_type = 'HTML_UPLOAD')::int AS html_count
        FROM submissions s
        WHERE s.exam_cycle_id = ${filter.examCycleId}::uuid
      `),
      getOrLoadStatsSnapshot(filter.examCycleId),
    ]);
    const r = (Array.from(countsRows)[0] ?? {}) as Record<string, unknown>;
    return {
      totalMatched: Number(r.total_matched ?? 0),
      activeCount: Number(r.active_count ?? 0),
      partialCount: Number(r.partial_count ?? 0),
      quarantinedCount: Number(r.quarantined_count ?? 0),
      urlCount: Number(r.url_count ?? 0),
      htmlCount: Number(r.html_count ?? 0),
      avgRawScore: snap.overallAvgRaw,
    };
  }

  const rows = hasScoreOrDiffFilter
    ? await db.execute(sql`
        WITH latest_snap AS (
          SELECT DISTINCT ON (submission_id)
            submission_id,
            snapshot_stage,
            raw_score
          FROM score_snapshots
          WHERE exam_cycle_id = ${filter.examCycleId}::uuid
          ORDER BY submission_id, version DESC
        ),
        tent_snap AS (
          SELECT DISTINCT ON (submission_id)
            submission_id,
            raw_score
          FROM score_snapshots
          WHERE exam_cycle_id = ${filter.examCycleId}::uuid
            AND snapshot_stage = 'TENTATIVE'
          ORDER BY submission_id, version ASC
        )
        SELECT
          count(*)::int AS total_matched,
          count(*) FILTER (WHERE s.is_quarantined = false AND s.is_partial = false)::int AS active_count,
          count(*) FILTER (WHERE s.is_partial = true)::int AS partial_count,
          count(*) FILTER (WHERE s.is_quarantined = true)::int AS quarantined_count,
          count(*) FILTER (WHERE s.source_type = 'URL')::int AS url_count,
          count(*) FILTER (WHERE s.source_type = 'HTML_UPLOAD')::int AS html_count,
          AVG(ls.raw_score) FILTER (WHERE s.is_partial = false)::numeric(12,5)::text AS avg_raw_score
        FROM submissions s
        LEFT JOIN latest_snap ls ON ls.submission_id = s.id
        LEFT JOIN tent_snap ts ON ts.submission_id = s.id
        WHERE ${whereSql}
      `)
    : await db.execute(sql`
        WITH latest_snap AS (
          SELECT DISTINCT ON (submission_id)
            submission_id,
            raw_score
          FROM score_snapshots
          WHERE exam_cycle_id = ${filter.examCycleId}::uuid
          ORDER BY submission_id, version DESC
        )
        SELECT
          count(*)::int AS total_matched,
          count(*) FILTER (WHERE s.is_quarantined = false AND s.is_partial = false)::int AS active_count,
          count(*) FILTER (WHERE s.is_partial = true)::int AS partial_count,
          count(*) FILTER (WHERE s.is_quarantined = true)::int AS quarantined_count,
          count(*) FILTER (WHERE s.source_type = 'URL')::int AS url_count,
          count(*) FILTER (WHERE s.source_type = 'HTML_UPLOAD')::int AS html_count,
          AVG(ls.raw_score) FILTER (WHERE s.is_partial = false)::numeric(12,5)::text AS avg_raw_score
        FROM submissions s
        LEFT JOIN latest_snap ls ON ls.submission_id = s.id
        WHERE ${whereSql}
      `);

  const r = (Array.from(rows)[0] ?? {}) as Record<string, unknown>;
  return {
    totalMatched: Number(r.total_matched ?? 0),
    activeCount: Number(r.active_count ?? 0),
    partialCount: Number(r.partial_count ?? 0),
    quarantinedCount: Number(r.quarantined_count ?? 0),
    urlCount: Number(r.url_count ?? 0),
    htmlCount: Number(r.html_count ?? 0),
    avgRawScore: typeof r.avg_raw_score === "string" ? r.avg_raw_score : null,
  };
}

async function queryMatchingSubmissionIds(
  filter: CandidateExplorerFilter,
  maxLimit = 500,
): Promise<string[]> {
  const db = getDb();
  if (!db) throw new Error("Database is not configured");

  const whereSql = buildExplorerWhereSql(filter);
  const rows = await db.execute(sql`
    WITH latest_snap AS (
      SELECT DISTINCT ON (submission_id)
        submission_id,
        snapshot_stage,
        raw_score
      FROM score_snapshots
      WHERE exam_cycle_id = ${filter.examCycleId}::uuid
      ORDER BY submission_id, version DESC
    ),
    tent_snap AS (
      SELECT DISTINCT ON (submission_id)
        submission_id,
        raw_score
      FROM score_snapshots
      WHERE exam_cycle_id = ${filter.examCycleId}::uuid
        AND snapshot_stage = 'TENTATIVE'
      ORDER BY submission_id, version ASC
    )
    SELECT s.id
    FROM submissions s
    LEFT JOIN latest_snap ls ON ls.submission_id = s.id
    LEFT JOIN tent_snap ts ON ts.submission_id = s.id
    WHERE ${whereSql}
    ORDER BY s.created_at DESC, s.id DESC
    LIMIT ${maxLimit}
  `);

  return (Array.from(rows) as Array<{ id: string }>).map((r) => r.id);
}

async function toggleSingleCandidateQuarantine(params: {
  submissionId: string;
  action: "QUARANTINE" | "RESTORE";
  reason: string;
  actor: { id: string; role: AdminRole };
  requestId: string | null;
}): Promise<
  | { ok: true; examCycleId: string; isQuarantined: boolean }
  | { ok: false; status: 404 | 503; error: string }
> {
  const db = getDb();
  if (!db) {
    return { ok: false, status: 503, error: "Database is not configured" };
  }

  const out = await db.transaction(async (tx) => {
    const [existing] = await tx
      .select({
        id: schema.submissions.id,
        examCycleId: schema.submissions.examCycleId,
        rollNumber: schema.submissions.rollNumber,
        isQuarantined: schema.submissions.isQuarantined,
        rawHtmlStorageKey: schema.submissions.rawHtmlStorageKey,
        parsedPayload: schema.submissions.parsedPayload,
      })
      .from(schema.submissions)
      .where(eq(schema.submissions.id, params.submissionId))
      .limit(1);

    if (!existing) return null;

    const now = new Date();
    const targetQuarantined = params.action === "QUARANTINE";

    await tx
      .update(schema.submissions)
      .set({
        isQuarantined: targetQuarantined,
        updatedAt: now,
      })
      .where(eq(schema.submissions.id, params.submissionId));

    if (targetQuarantined) {
      const [openQ] = await tx
        .select({ id: schema.quarantine.id })
        .from(schema.quarantine)
        .where(
          and(
            eq(schema.quarantine.submissionId, params.submissionId),
            inArray(schema.quarantine.status, ["PENDING", "ESCALATED"]),
          ),
        )
        .limit(1);

      if (!openQ) {
        await tx.insert(schema.quarantine).values({
          examCycleId: existing.examCycleId,
          submissionId: existing.id,
          rollNumber: existing.rollNumber,
          reason: "TAMPERED_HTML_CHECKSUM",
          details: {
            manualQuarantine: true,
            reason: params.reason,
          },
          rawHtmlStorageKey: existing.rawHtmlStorageKey,
          rawPayload: existing.parsedPayload,
          status: "PENDING",
        });
      }
    } else {
      await tx
        .update(schema.quarantine)
        .set({
          status: "APPROVED",
          reviewedBy: params.actor.id,
          reviewedAt: now,
          resolutionNote: `Restored from Candidate Explorer: ${params.reason}`,
        })
        .where(
          and(
            eq(schema.quarantine.submissionId, params.submissionId),
            inArray(schema.quarantine.status, ["PENDING", "ESCALATED"]),
          ),
        );
    }

    await tx.insert(schema.auditLogs).values({
      actorUserId: params.actor.id,
      actorRole: params.actor.role,
      action:
        params.action === "QUARANTINE"
          ? "CANDIDATE_QUARANTINE"
          : "CANDIDATE_RESTORE",
      targetType: "submission",
      targetId: params.submissionId,
      beforeJson: { isQuarantined: existing.isQuarantined },
      afterJson: { isQuarantined: targetQuarantined, reason: params.reason },
      requestId: params.requestId,
    });

    return {
      examCycleId: existing.examCycleId,
      isQuarantined: targetQuarantined,
    };
  });

  if (!out) {
    return { ok: false, status: 404, error: "Candidate submission not found" };
  }

  return { ok: true, ...out };
}

async function rescoreSingleCandidate(params: {
  submissionId: string;
  reason: string;
  actor: { id: string; role: AdminRole };
  requestId: string | null;
  markingSchemeCache?: Map<
    string,
    (typeof schema.examCycles.$inferSelect)["markingScheme"]
  >;
}): Promise<
  | { ok: true; examCycleId: string; result: CandidateRescoreResult }
  | { ok: false; status: 400 | 404 | 422 | 503; error: string }
> {
  const db = getDb();
  if (!db) {
    return { ok: false, status: 503, error: "Database is not configured" };
  }

  const [existing] = await db
    .select({
      id: schema.submissions.id,
      examCycleId: schema.submissions.examCycleId,
      rawHtmlStorageKey: schema.submissions.rawHtmlStorageKey,
      parsedPayload: schema.submissions.parsedPayload,
      parserProfileId: schema.submissions.parserProfileId,
      matchedParserProfileId: schema.submissions.matchedParserProfileId,
      matchedStrategyType: schema.submissions.matchedStrategyType,
    })
    .from(schema.submissions)
    .where(eq(schema.submissions.id, params.submissionId))
    .limit(1);

  if (!existing) {
    return { ok: false, status: 404, error: "Candidate submission not found" };
  }

  let markingScheme = params.markingSchemeCache?.get(existing.examCycleId);
  if (!markingScheme) {
    const [cycleRow] = await db
      .select({ markingScheme: schema.examCycles.markingScheme })
      .from(schema.examCycles)
      .where(eq(schema.examCycles.id, existing.examCycleId))
      .limit(1);
    if (!cycleRow) {
      return { ok: false, status: 404, error: "Exam cycle not found" };
    }
    markingScheme = cycleRow.markingScheme;
    params.markingSchemeCache?.set(existing.examCycleId, markingScheme);
  }
  const cycle = { markingScheme };

  let mode: "REPARSE_HTML" | "RESCORE_STORED" = "RESCORE_STORED";
  let questions: ParsedQuestion[] = [];
  let updatedParsedPayload: Record<string, unknown> | null = null;
  let updatedSha256: string | null = null;
  let updatedParserProfileId: string | null = null;
  let updatedParserVersion: number | null = null;
  let updatedStrategyType: "nested_block" | null = null;

  if (existing.rawHtmlStorageKey) {
    try {
      const rawHtml = await readUnstrippedCapture({
        storageKey: existing.rawHtmlStorageKey,
        encryptionKeyBase64: env.CAPTURE_ENCRYPTION_KEY,
      });
      const context = await getActiveExamCycleContext(existing.examCycleId);
      if (context) {
        const reparsed = parseMultiPartResponseSheets(
          [rawHtml],
          context.profile,
        );
        questions = reparsed.questions;
        updatedParsedPayload = reparsed as unknown as Record<string, unknown>;
        updatedSha256 = sha256Hex(rawHtml);
        updatedParserProfileId = context.parserProfileId;
        updatedParserVersion = context.parserProfileVersion;
        updatedStrategyType = context.profile.strategyType;
        mode = "REPARSE_HTML";
      }
    } catch {
      // Fall back to stored parsedPayload.questions when raw HTML cannot be re-parsed cleanly.
    }
  }

  if (mode === "RESCORE_STORED") {
    const rawQuestions = existing.parsedPayload?.questions;
    if (!Array.isArray(rawQuestions) || rawQuestions.length === 0) {
      return {
        ok: false,
        status: 400,
        error:
          "No readable HTML capture or stored question array available to re-score.",
      };
    }
    questions = rawQuestions as ParsedQuestion[];
  }

  const { score, subjectBreakdown } = scoreParsedQuestions(
    questions,
    cycle.markingScheme,
  );

  const txOut = await db.transaction(async (tx) => {
    const [latestSnap] = await tx
      .select()
      .from(schema.scoreSnapshots)
      .where(eq(schema.scoreSnapshots.submissionId, existing.id))
      .orderBy(desc(schema.scoreSnapshots.version))
      .limit(1);

    const nextVersion = (latestSnap?.version ?? 0) + 1;
    const scoreDiffFromPrevious = latestSnap
      ? formatDecimal(
          parseDecimal(score.rawScore) - parseDecimal(latestSnap.rawScore),
        )
      : null;

    if (mode === "REPARSE_HTML" && updatedParsedPayload) {
      await tx
        .update(schema.submissions)
        .set({
          parsedPayload: updatedParsedPayload,
          ...(updatedSha256 ? { rawHtmlSha256: updatedSha256 } : {}),
          ...(updatedParserProfileId
            ? { matchedParserProfileId: updatedParserProfileId }
            : {}),
          ...(updatedStrategyType
            ? { matchedStrategyType: updatedStrategyType }
            : {}),
          updatedAt: new Date(),
        })
        .where(eq(schema.submissions.id, existing.id));
    }

    await tx.insert(schema.scoreSnapshots).values({
      submissionId: existing.id,
      examCycleId: existing.examCycleId,
      version: nextVersion,
      snapshotStage: latestSnap?.snapshotStage ?? "TENTATIVE",
      answerKeyVersion: latestSnap?.answerKeyVersion ?? 1,
      normalizationFormulaId: latestSnap?.normalizationFormulaId ?? null,
      rawScore: score.rawScore,
      bonusMarks: score.bonusMarks,
      bonusIncludedInTotal: score.bonusIncludedInTotal,
      normalizedScore: latestSnap?.normalizedScore ?? null,
      accuracyPct: score.accuracyPct,
      scoreDiffFromPrevious,
      attemptedCount: score.attemptedCount,
      unattemptedCount: score.unattemptedCount,
      rightCount: score.rightCount,
      wrongCount: score.wrongCount,
      subjectBreakdown,
      rankMetrics: latestSnap?.rankMetrics ?? null,
    });

    await tx.insert(schema.auditLogs).values({
      actorUserId: params.actor.id,
      actorRole: params.actor.role,
      action: "CANDIDATE_RESCORE",
      targetType: "submission",
      targetId: existing.id,
      beforeJson: latestSnap
        ? {
            snapshotVersion: latestSnap.version,
            rawScore: latestSnap.rawScore,
          }
        : null,
      afterJson: {
        mode,
        snapshotVersion: nextVersion,
        rawScore: score.rawScore,
        scoreDiffFromPrevious,
        questionCount: questions.length,
        parserProfileVersion: updatedParserVersion,
        reason: params.reason,
      },
      requestId: params.requestId,
    });

    return { nextVersion, scoreDiffFromPrevious };
  });

  return {
    ok: true,
    examCycleId: existing.examCycleId,
    result: {
      ok: true,
      submissionId: existing.id,
      mode,
      snapshotVersion: txOut.nextVersion,
      rawScore: score.rawScore,
      scoreDiffFromPrevious: txOut.scoreDiffFromPrevious,
      questionCount: questions.length,
      parserProfileVersion: updatedParserVersion,
    },
  };
}

export const adminCandidatesRouter = new Hono<{ Variables: AuthVariables }>()
  // --- 1. Submissions & Candidate Explorer (default list + search + facets + keyset pagination) ---
  .get(
    "/",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR", "SUPPORT"),
    defineHandler({ query: candidateExplorerQuerySchema })(
      async (c, { query }) => {
        const db = getDb();
        if (!db) {
          return c.json({ error: "Database is not configured" }, 503);
        }

        const { sort, cursor: rawCursor, limit, ...filter } = query;
        const decodedCursor = decodeExplorerCursor(rawCursor, sort);

        const [rows, summary, shiftRows] = await Promise.all([
          queryExplorerRows({
            filter,
            sort,
            cursor: decodedCursor,
            limit: limit + 1,
          }),
          queryExplorerSummary(filter),
          db
            .selectDistinct({ shiftKey: schema.submissions.shiftKey })
            .from(schema.submissions)
            .where(eq(schema.submissions.examCycleId, filter.examCycleId))
            .orderBy(schema.submissions.shiftKey),
        ]);

        const hasMore = rows.length > limit;
        const pageRows = hasMore ? rows.slice(0, limit) : rows;
        const lastRow = pageRows[pageRows.length - 1];
        const nextCursor =
          hasMore && lastRow
            ? encodeExplorerCursor({
                sort,
                v: cursorValueForRow(sort, lastRow),
                id: lastRow.id,
              })
            : null;

        return c.json({
          examCycleId: filter.examCycleId,
          items: pageRows.map(mapExplorerRow),
          nextCursor,
          summary,
          shifts: shiftRows.map((s) => s.shiftKey),
        });
      },
    ),
  )
  // --- Profile Change Requests Queue (Option B + Smart Auto-Approve fallback) ---
  .get("/change-requests", requireRole("SUPPORT", "SUPER_ADMIN"), async (c) => {
    const db = getDb();
    if (!db) {
      return c.json({ error: "Database is not configured" }, 503);
    }
    const examCycleId = c.req.query("examCycleId")?.trim();
    const statusParam = c.req.query("status")?.trim() || "PENDING";
    if (!examCycleId || !uuidParamSchema.safeParse(examCycleId).success) {
      return c.json({ error: "Valid examCycleId UUID is required" }, 400);
    }

    const whereCond =
      statusParam === "ALL"
        ? eq(schema.profileChangeRequests.examCycleId, examCycleId)
        : and(
            eq(schema.profileChangeRequests.examCycleId, examCycleId),
            eq(
              schema.profileChangeRequests.status,
              statusParam as
                | "PENDING"
                | "AUTO_APPROVED"
                | "APPROVED"
                | "REJECTED",
            ),
          );

    const [rows, countsRows] = await Promise.all([
      db
        .select({
          id: schema.profileChangeRequests.id,
          examCycleId: schema.profileChangeRequests.examCycleId,
          submissionId: schema.profileChangeRequests.submissionId,
          rollNumber: schema.profileChangeRequests.rollNumber,
          currentDetails: schema.profileChangeRequests.currentDetails,
          requestedDetails: schema.profileChangeRequests.requestedDetails,
          reasonNote: schema.profileChangeRequests.reasonNote,
          status: schema.profileChangeRequests.status,
          autoApprovalReason: schema.profileChangeRequests.autoApprovalReason,
          reviewedBy: schema.profileChangeRequests.reviewedBy,
          reviewedAt: schema.profileChangeRequests.reviewedAt,
          resolutionNote: schema.profileChangeRequests.resolutionNote,
          createdAt: schema.profileChangeRequests.createdAt,
          candidateName: schema.submissions.candidateName,
          shiftKey: schema.submissions.shiftKey,
          sourceType: schema.submissions.sourceType,
          hasPasscode: sql<boolean>`(${schema.submissions.passwordHash} IS NOT NULL)`,
        })
        .from(schema.profileChangeRequests)
        .innerJoin(
          schema.submissions,
          eq(schema.submissions.id, schema.profileChangeRequests.submissionId),
        )
        .where(whereCond)
        .orderBy(desc(schema.profileChangeRequests.createdAt))
        .limit(200),
      db.execute(sql`
          SELECT
            count(*) FILTER (WHERE status = 'PENDING')::int AS pending,
            count(*) FILTER (WHERE status = 'AUTO_APPROVED')::int AS auto_approved,
            count(*) FILTER (WHERE status = 'APPROVED')::int AS approved,
            count(*) FILTER (WHERE status = 'REJECTED')::int AS rejected
          FROM profile_change_requests
          WHERE exam_cycle_id = ${examCycleId}::uuid
        `),
    ]);

    const cr = (Array.from(countsRows)[0] ?? {}) as Record<string, unknown>;
    return c.json({
      items: rows,
      counts: {
        pending: Number(cr.pending ?? 0),
        autoApproved: Number(cr.auto_approved ?? 0),
        approved: Number(cr.approved ?? 0),
        rejected: Number(cr.rejected ?? 0),
      },
    });
  })
  .post(
    "/change-requests/:id/resolve",
    requireRole("SUPPORT", "SUPER_ADMIN"),
    defineHandler({ json: profileChangeResolveSchema })(async (c, { json }) => {
      const id = c.req.param("id");
      if (!id || !uuidParamSchema.safeParse(id).success) {
        return c.json({ error: "Invalid request UUID" }, 400);
      }
      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }
      const actor = getAuthUser(c);
      const requestId = c.res.headers.get("x-request-id") ?? null;

      const result = await db.transaction(async (tx) => {
        const [reqRow] = await tx
          .select()
          .from(schema.profileChangeRequests)
          .where(eq(schema.profileChangeRequests.id, id))
          .limit(1);
        if (!reqRow) return { kind: "not_found" as const };
        if (reqRow.status !== "PENDING") {
          return {
            kind: "already_resolved" as const,
            status: reqRow.status,
          };
        }

        if (json.action === "REJECT") {
          const [updated] = await tx
            .update(schema.profileChangeRequests)
            .set({
              status: "REJECTED",
              reviewedBy: actor.id,
              reviewedAt: new Date(),
              resolutionNote: json.resolutionNote ?? null,
            })
            .where(eq(schema.profileChangeRequests.id, id))
            .returning();

          await tx.insert(schema.auditLogs).values({
            actorUserId: actor.id,
            actorRole: toAdminRole(actor.role),
            action: "CANDIDATE_PROFILE_CHANGE_REJECTED",
            targetType: "profile_change_request",
            targetId: id,
            beforeJson: reqRow as unknown as Record<string, unknown>,
            afterJson: (updated ?? {}) as Record<string, unknown>,
            requestId,
          });
          return {
            kind: "resolved" as const,
            examCycleId: reqRow.examCycleId,
            request: updated,
          };
        }

        const [sub] = await tx
          .select()
          .from(schema.submissions)
          .where(eq(schema.submissions.id, reqRow.submissionId))
          .limit(1);
        if (!sub) return { kind: "not_found" as const };

        await tx
          .update(schema.submissions)
          .set({
            verticalCategory: reqRow.requestedDetails.verticalCategory,
            horizontalCategory: reqRow.requestedDetails.horizontalCategory,
            gender: reqRow.requestedDetails.gender,
            regionCode: reqRow.requestedDetails.regionCode ?? null,
            paperLanguage: reqRow.requestedDetails.paperLanguage,
            extraFields: reqRow.requestedDetails.extraFields ?? {},
            updatedAt: new Date(),
          })
          .where(eq(schema.submissions.id, sub.id));

        await shiftSubmissionHistogramBucket(tx, {
          submissionId: sub.id,
          examCycleId: sub.examCycleId,
          shiftKey: sub.shiftKey,
          isVerified: sub.isVerified,
          isQuarantined: sub.isQuarantined,
          isPartial: sub.isPartial,
          oldVertical: sub.verticalCategory,
          oldGender: sub.gender,
          newVertical: reqRow.requestedDetails.verticalCategory,
          newGender: reqRow.requestedDetails.gender,
        });

        const [updated] = await tx
          .update(schema.profileChangeRequests)
          .set({
            status: "APPROVED",
            reviewedBy: actor.id,
            reviewedAt: new Date(),
            resolutionNote: json.resolutionNote ?? null,
          })
          .where(eq(schema.profileChangeRequests.id, id))
          .returning();

        await tx.insert(schema.auditLogs).values({
          actorUserId: actor.id,
          actorRole: toAdminRole(actor.role),
          action: "CANDIDATE_PROFILE_CHANGE_APPROVED",
          targetType: "submission",
          targetId: sub.id,
          beforeJson: reqRow.currentDetails as unknown as Record<
            string,
            unknown
          >,
          afterJson: {
            ...(reqRow.requestedDetails as unknown as Record<string, unknown>),
            requestId: id,
            resolutionNote: json.resolutionNote ?? null,
          },
          requestId,
        });

        return {
          kind: "resolved" as const,
          examCycleId: reqRow.examCycleId,
          request: updated,
        };
      });

      if (result.kind === "not_found") {
        return c.json({ error: "Change request not found" }, 404);
      }
      if (result.kind === "already_resolved") {
        return c.json({ error: `Request was already ${result.status}` }, 409);
      }

      await publishCacheInvalidation(
        CACHE_INVALIDATION_CHANNELS.analytics,
        result.examCycleId,
      );
      return c.json({ request: result.request });
    }),
  )
  // --- Legacy exact roll-number lookup (preserved for Ctrl+K quick jump) ---
  .get(
    "/lookup",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR", "SUPPORT"),
    async (c) => {
      const rollNumber = c.req.query("rollNumber")?.trim();
      const examCycleId = c.req.query("examCycleId")?.trim();
      if (!rollNumber) {
        return c.json({ error: "rollNumber query parameter is required" }, 400);
      }

      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }

      const conditions = [eq(schema.submissions.rollNumber, rollNumber)];
      if (examCycleId) {
        conditions.push(eq(schema.submissions.examCycleId, examCycleId));
      }

      const candidates = await db
        .select({
          id: schema.submissions.id,
          examCycleId: schema.submissions.examCycleId,
          rollNumber: schema.submissions.rollNumber,
          candidateName: schema.submissions.candidateName,
          dob: schema.submissions.dob,
          examDate: schema.submissions.examDate,
          examTime: schema.submissions.examTime,
          shiftKey: schema.submissions.shiftKey,
          venue: schema.submissions.venue,
          examSubject: schema.submissions.examSubject,
          verticalCategory: schema.submissions.verticalCategory,
          horizontalCategory: schema.submissions.horizontalCategory,
          gender: schema.submissions.gender,
          regionCode: schema.submissions.regionCode,
          paperLanguage: schema.submissions.paperLanguage,
          extraFields: schema.submissions.extraFields,
          sourceType: schema.submissions.sourceType,
          isQuarantined: schema.submissions.isQuarantined,
          createdAt: schema.submissions.createdAt,
          updatedAt: schema.submissions.updatedAt,
        })
        .from(schema.submissions)
        .where(and(...conditions))
        .orderBy(desc(schema.submissions.createdAt))
        .limit(50);

      return c.json({ candidates });
    },
  )
  // --- Streaming CSV Export (SUPER_ADMIN only, audited) ---
  .get(
    "/export",
    requireRole("SUPER_ADMIN"),
    defineHandler({ query: candidateExplorerQuerySchema })(
      async (c, { query }) => {
        const db = getDb();
        if (!db) {
          return c.json({ error: "Database is not configured" }, 503);
        }

        const actor = getAuthUser(c);
        const requestId = c.res.headers.get("x-request-id") ?? null;
        const { sort, cursor: _ignored, limit: _lim, ...filter } = query;

        const [cycle] = await db
          .select({ slug: schema.examCycles.slug })
          .from(schema.examCycles)
          .where(eq(schema.examCycles.id, filter.examCycleId))
          .limit(1);

        const summary = await queryExplorerSummary(filter);

        await db.insert(schema.auditLogs).values({
          actorUserId: actor.id,
          actorRole: "SUPER_ADMIN",
          action: "CANDIDATE_EXPORT_CSV",
          targetType: "exam_cycle",
          targetId: filter.examCycleId,
          beforeJson: null,
          afterJson: {
            filter,
            sort,
            estimatedRowCount: summary.totalMatched,
          },
          requestId,
        });

        const encoder = new TextEncoder();
        const header = [
          "id",
          "rollNumber",
          "candidateName",
          "dob",
          "examDate",
          "examTime",
          "shiftKey",
          "venue",
          "examSubject",
          "verticalCategory",
          "horizontalCategory",
          "gender",
          "regionCode",
          "paperLanguage",
          "sourceType",
          "isQuarantined",
          "hasPasscode",
          "rawScore",
          "normalizedScore",
          "bonusMarks",
          "accuracyPct",
          "rightCount",
          "wrongCount",
          "unattemptedCount",
          "snapshotStage",
          "finalDiff",
          "parserVersion",
          "parserStrategy",
          "createdAt",
        ].join(",");

        const stream = new ReadableStream({
          async start(controller) {
            try {
              controller.enqueue(encoder.encode(`${header}\n`));
              let nextCursor: ExplorerCursorPayload | null = null;
              const chunkSize = 500;
              while (true) {
                const batch = await queryExplorerRows({
                  filter,
                  sort,
                  cursor: nextCursor,
                  limit: chunkSize,
                });
                if (batch.length === 0) break;

                const lines = batch.map((row) => {
                  const mapped = mapExplorerRow(row);
                  return [
                    mapped.id,
                    mapped.rollNumber,
                    mapped.candidateName,
                    mapped.dob,
                    mapped.examDate,
                    mapped.examTime,
                    mapped.shiftKey,
                    mapped.venue,
                    mapped.examSubject,
                    mapped.verticalCategory,
                    mapped.horizontalCategory,
                    mapped.gender,
                    mapped.regionCode,
                    mapped.paperLanguage,
                    mapped.sourceType,
                    mapped.isQuarantined,
                    mapped.hasPasscode,
                    mapped.rawScore,
                    mapped.normalizedScore,
                    mapped.bonusMarks,
                    mapped.accuracyPct,
                    mapped.rightCount,
                    mapped.wrongCount,
                    mapped.unattemptedCount,
                    mapped.snapshotStage,
                    mapped.finalDiff,
                    mapped.parserVersion,
                    mapped.matchedStrategyType,
                    mapped.createdAt,
                  ]
                    .map(escapeCsvCell)
                    .join(",");
                });

                controller.enqueue(encoder.encode(`${lines.join("\n")}\n`));

                if (batch.length < chunkSize) break;
                const last = batch[batch.length - 1];
                if (!last) break;
                nextCursor = {
                  sort,
                  v: cursorValueForRow(sort, last),
                  id: last.id,
                };
              }
              controller.close();
            } catch (err) {
              controller.error(err);
            }
          },
        });

        const safeSlug = (cycle?.slug ?? "cycle").replace(
          /[^a-zA-Z0-9_-]/g,
          "_",
        );
        const dateStamp = new Date().toISOString().slice(0, 10);
        return new Response(stream, {
          status: 200,
          headers: {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": `attachment; filename="candidates-${safeSlug}-${dateStamp}.csv"`,
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
          },
        });
      },
    ),
  )
  // --- Bulk Action (IDs or verified filter scope capped at 500) ---
  .post(
    "/bulk-action",
    requireRole("KEY_MODERATOR", "SUPER_ADMIN"),
    defineHandler({ json: candidateBulkActionSchema })(async (c, { json }) => {
      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }

      const actor = getAuthUser(c);
      const actorRole = toAdminRole(actor.role);
      const requestId = c.res.headers.get("x-request-id") ?? null;

      let targetIds: string[];
      if (json.scope === "ids") {
        targetIds = [...new Set(json.ids)];
      } else {
        const liveSummary = await queryExplorerSummary(json.filter);
        if (liveSummary.totalMatched !== json.expectedCount) {
          return c.json(
            {
              error: `Filter results changed (${liveSummary.totalMatched} match now vs ${json.expectedCount} expected). Refresh and try again.`,
              code: "STALE_FILTER_COUNT",
              liveCount: liveSummary.totalMatched,
            },
            409,
          );
        }
        if (liveSummary.totalMatched > 500) {
          return c.json(
            {
              error:
                "Bulk filter actions are capped at 500 matching rows. Narrow your filters first.",
              code: "FILTER_CAP_EXCEEDED",
            },
            400,
          );
        }
        targetIds = await queryMatchingSubmissionIds(json.filter, 500);
      }

      const succeeded: string[] = [];
      const failed: Array<{ id: string; error: string }> = [];
      let skippedPartialCount = 0;
      const touchedCycles = new Set<string>();

      if (json.action === "RESCORE") {
        // Automatically skip in-flight partial rows during bulk rescore.
        const partialCheckRows =
          targetIds.length > 0
            ? await db
                .select({ id: schema.submissions.id })
                .from(schema.submissions)
                .where(
                  and(
                    inArray(schema.submissions.id, targetIds),
                    eq(schema.submissions.isPartial, true),
                  ),
                )
            : [];
        const partialIds = new Set(partialCheckRows.map((r) => r.id));
        skippedPartialCount = partialIds.size;

        const markingSchemeCache = new Map<
          string,
          (typeof schema.examCycles.$inferSelect)["markingScheme"]
        >();
        for (const id of targetIds) {
          if (partialIds.has(id)) continue;
          const outcome = await rescoreSingleCandidate({
            submissionId: id,
            reason: json.reason,
            actor: { id: actor.id, role: actorRole },
            requestId,
            markingSchemeCache,
          });
          if (outcome.ok) {
            succeeded.push(id);
            touchedCycles.add(outcome.examCycleId);
          } else {
            failed.push({ id, error: outcome.error });
          }
        }
      } else if (targetIds.length > 0) {
        // Single-transaction batched QUARANTINE / RESTORE (skipping in-flight partial rows on QUARANTINE).
        const targetQuarantined = json.action === "QUARANTINE";
        const now = new Date();
        await db.transaction(async (tx) => {
          const existingRows = await tx
            .select({
              id: schema.submissions.id,
              examCycleId: schema.submissions.examCycleId,
              rollNumber: schema.submissions.rollNumber,
              isQuarantined: schema.submissions.isQuarantined,
              isPartial: schema.submissions.isPartial,
              rawHtmlStorageKey: schema.submissions.rawHtmlStorageKey,
              parsedPayload: schema.submissions.parsedPayload,
            })
            .from(schema.submissions)
            .where(inArray(schema.submissions.id, targetIds));

          const existingById = new Map(existingRows.map((r) => [r.id, r]));
          const foundRows: typeof existingRows = [];
          for (const id of targetIds) {
            const row = existingById.get(id);
            if (!row) {
              failed.push({ id, error: "Candidate submission not found" });
              continue;
            }
            if (targetQuarantined && row.isPartial) {
              skippedPartialCount += 1;
              continue;
            }
            foundRows.push(row);
            succeeded.push(row.id);
            touchedCycles.add(row.examCycleId);
          }

          if (foundRows.length === 0) return;
          const foundIds = foundRows.map((r) => r.id);

          // 1) Batch update submissions.
          await tx
            .update(schema.submissions)
            .set({ isQuarantined: targetQuarantined, updatedAt: now })
            .where(inArray(schema.submissions.id, foundIds));

          // 2) Batch reconcile quarantine rows.
          if (targetQuarantined) {
            const openQRows = await tx
              .select({ submissionId: schema.quarantine.submissionId })
              .from(schema.quarantine)
              .where(
                and(
                  inArray(schema.quarantine.submissionId, foundIds),
                  inArray(schema.quarantine.status, ["PENDING", "ESCALATED"]),
                ),
              );
            const hasOpenQ = new Set(
              openQRows
                .map((r) => r.submissionId)
                .filter((sid): sid is string => Boolean(sid)),
            );
            const toInsert = foundRows
              .filter((r) => !hasOpenQ.has(r.id))
              .map((r) => ({
                examCycleId: r.examCycleId,
                submissionId: r.id,
                rollNumber: r.rollNumber,
                reason: "TAMPERED_HTML_CHECKSUM" as const,
                details: {
                  manualQuarantine: true,
                  reason: json.reason,
                },
                rawHtmlStorageKey: r.rawHtmlStorageKey,
                rawPayload: r.parsedPayload,
                status: "PENDING" as const,
              }));
            if (toInsert.length > 0) {
              await tx.insert(schema.quarantine).values(toInsert);
            }
          } else {
            await tx
              .update(schema.quarantine)
              .set({
                status: "APPROVED",
                reviewedBy: actor.id,
                reviewedAt: now,
                resolutionNote: `Restored from Candidate Explorer: ${json.reason}`,
              })
              .where(
                and(
                  inArray(schema.quarantine.submissionId, foundIds),
                  inArray(schema.quarantine.status, ["PENDING", "ESCALATED"]),
                ),
              );
          }

          // 3) Single batched audit_logs insert.
          await tx.insert(schema.auditLogs).values(
            foundRows.map((row) => ({
              actorUserId: actor.id,
              actorRole,
              action: targetQuarantined
                ? "CANDIDATE_QUARANTINE"
                : "CANDIDATE_RESTORE",
              targetType: "submission",
              targetId: row.id,
              beforeJson: { isQuarantined: row.isQuarantined },
              afterJson: {
                isQuarantined: targetQuarantined,
                reason: json.reason,
                bulk: true,
              },
              requestId,
            })),
          );
        });
      }

      for (const cycleId of touchedCycles) {
        await publishCacheInvalidation(
          CACHE_INVALIDATION_CHANNELS.analytics,
          cycleId,
        );
      }

      return c.json({
        action: json.action,
        scope: json.scope,
        totalTargeted: targetIds.length,
        succeeded,
        failed,
        skippedPartialCount,
      });
    }),
  )
  // --- 360° Candidate Inspection ---
  .get(
    "/:id/inspect",
    requireRole("SUPER_ADMIN", "KEY_MODERATOR", "SUPPORT"),
    async (c) => {
      const id = c.req.param("id");
      if (!uuidParamSchema.safeParse(id).success) {
        return c.json({ error: "Invalid submission UUID" }, 400);
      }

      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }

      const [sub] = await db
        .select({
          id: schema.submissions.id,
          examCycleId: schema.submissions.examCycleId,
          rollNumber: schema.submissions.rollNumber,
          candidateName: schema.submissions.candidateName,
          dob: schema.submissions.dob,
          examDate: schema.submissions.examDate,
          examTime: schema.submissions.examTime,
          shiftKey: schema.submissions.shiftKey,
          venue: schema.submissions.venue,
          examSubject: schema.submissions.examSubject,
          verticalCategory: schema.submissions.verticalCategory,
          horizontalCategory: schema.submissions.horizontalCategory,
          gender: schema.submissions.gender,
          regionCode: schema.submissions.regionCode,
          paperLanguage: schema.submissions.paperLanguage,
          extraFields: schema.submissions.extraFields,
          sourceType: schema.submissions.sourceType,
          sourceUrl: schema.submissions.sourceUrl,
          rawHtmlStorageKey: schema.submissions.rawHtmlStorageKey,
          parsedPayload: schema.submissions.parsedPayload,
          parserProfileId: schema.submissions.parserProfileId,
          matchedParserProfileId: schema.submissions.matchedParserProfileId,
          isQuarantined: schema.submissions.isQuarantined,
          hasPasscode: sql<boolean>`${schema.submissions.passwordHash} IS NOT NULL`,
          createdAt: schema.submissions.createdAt,
          updatedAt: schema.submissions.updatedAt,
        })
        .from(schema.submissions)
        .where(eq(schema.submissions.id, id))
        .limit(1);

      if (!sub) {
        return c.json({ error: "Candidate submission not found" }, 404);
      }

      const effectiveParserId =
        sub.matchedParserProfileId ?? sub.parserProfileId;

      const [
        parserRows,
        snapshotRows,
        diffRows,
        objectionRows,
        quarantineRows,
      ] = await Promise.all([
        db
          .select({
            id: schema.parserProfiles.id,
            version: schema.parserProfiles.version,
            variantKey: schema.parserProfiles.variantKey,
            strategyType: schema.parserProfiles.strategyType,
            checksum: schema.parserProfiles.checksum,
          })
          .from(schema.parserProfiles)
          .where(eq(schema.parserProfiles.id, effectiveParserId))
          .limit(1),
        db
          .select()
          .from(schema.scoreSnapshots)
          .where(eq(schema.scoreSnapshots.submissionId, id))
          .orderBy(desc(schema.scoreSnapshots.version)),
        db
          .select()
          .from(schema.questionScoreDiffs)
          .where(eq(schema.questionScoreDiffs.submissionId, id))
          .orderBy(desc(schema.questionScoreDiffs.createdAt)),
        db
          .select()
          .from(schema.objectionReviews)
          .where(
            and(
              eq(schema.objectionReviews.examCycleId, sub.examCycleId),
              eq(schema.objectionReviews.shiftKey, sub.shiftKey),
            ),
          ),
        db
          .select({ id: schema.quarantine.id })
          .from(schema.quarantine)
          .where(eq(schema.quarantine.submissionId, id))
          .orderBy(desc(schema.quarantine.createdAt)),
      ]);

      const qIds = quarantineRows.map((q) => q.id);
      const auditWhere =
        qIds.length > 0
          ? or(
              and(
                eq(schema.auditLogs.targetType, "submission"),
                eq(schema.auditLogs.targetId, id),
              ),
              and(
                eq(schema.auditLogs.targetType, "quarantine"),
                inArray(schema.auditLogs.targetId, qIds),
              ),
            )
          : and(
              eq(schema.auditLogs.targetType, "submission"),
              eq(schema.auditLogs.targetId, id),
            );

      const auditRows = await db
        .select({
          id: schema.auditLogs.id,
          actorUserId: schema.auditLogs.actorUserId,
          actorRole: schema.auditLogs.actorRole,
          action: schema.auditLogs.action,
          targetType: schema.auditLogs.targetType,
          targetId: schema.auditLogs.targetId,
          beforeJson: schema.auditLogs.beforeJson,
          afterJson: schema.auditLogs.afterJson,
          createdAt: schema.auditLogs.createdAt,
        })
        .from(schema.auditLogs)
        .where(auditWhere)
        .orderBy(desc(schema.auditLogs.createdAt))
        .limit(100);

      const snapshots: CandidateInspectSnapshot[] = snapshotRows.map((s) => ({
        id: s.id,
        version: s.version,
        snapshotStage: s.snapshotStage,
        answerKeyVersion: s.answerKeyVersion,
        rawScore: s.rawScore,
        bonusMarks: s.bonusMarks,
        bonusIncludedInTotal: s.bonusIncludedInTotal,
        normalizedScore: s.normalizedScore,
        accuracyPct: s.accuracyPct,
        scoreDiffFromPrevious: s.scoreDiffFromPrevious,
        attemptedCount: s.attemptedCount,
        unattemptedCount: s.unattemptedCount,
        rightCount: s.rightCount,
        wrongCount: s.wrongCount,
        subjectBreakdown: s.subjectBreakdown,
        rankMetrics: s.rankMetrics ?? null,
        createdAt: s.createdAt.toISOString(),
      }));

      const latestSnapshot = snapshots[0] ?? null;
      const tentativeSnapshot =
        [...snapshots].reverse().find((s) => s.snapshotStage === "TENTATIVE") ??
        null;
      const finalDiff =
        latestSnapshot &&
        tentativeSnapshot &&
        (latestSnapshot.snapshotStage === "REVISED" ||
          latestSnapshot.snapshotStage === "FINAL")
          ? formatDecimal(
              parseDecimal(latestSnapshot.rawScore) -
                parseDecimal(tentativeSnapshot.rawScore),
            )
          : null;

      const diffByQid = new Map<string, (typeof diffRows)[number]>();
      for (const d of diffRows) {
        if (!diffByQid.has(d.questionId)) {
          diffByQid.set(d.questionId, d);
        }
      }

      const objByQid = new Map(objectionRows.map((o) => [o.questionId, o]));
      const rawQuestions = Array.isArray(sub.parsedPayload?.questions)
        ? (sub.parsedPayload.questions as ParsedQuestion[])
        : [];

      const questions: CandidateInspectQuestion[] = rawQuestions.map((q) => {
        const diff = diffByQid.get(q.questionId);
        const obj = objByQid.get(q.questionId);
        return {
          questionId: q.questionId,
          section: q.rawSection ?? q.normalizedSubject ?? "",
          normalizedSubject: q.normalizedSubject,
          chosenOption: q.chosenOption ?? null,
          officialKey: q.officialKey ?? null,
          status: q.status,
          flipState: diff?.flipState ?? null,
          tentativeStatus: diff?.tentativeStatus ?? null,
          finalStatus: diff?.finalStatus ?? null,
          scoreDelta: diff?.scoreDelta ?? null,
          objectionDecision: obj?.decision ?? null,
          objectionNote: obj?.pinnedNote ?? null,
        };
      });

      return c.json({
        candidate: {
          id: sub.id,
          examCycleId: sub.examCycleId,
          rollNumber: sub.rollNumber,
          candidateName: sub.candidateName,
          dob: sub.dob?.toISOString() ?? null,
          examDate: sub.examDate?.toISOString() ?? null,
          examTime: sub.examTime,
          shiftKey: sub.shiftKey,
          venue: sub.venue,
          examSubject: sub.examSubject,
          verticalCategory: sub.verticalCategory,
          horizontalCategory: sub.horizontalCategory,
          gender: sub.gender,
          regionCode: sub.regionCode,
          paperLanguage: sub.paperLanguage,
          extraFields: sub.extraFields,
          sourceType: sub.sourceType,
          sourceUrl: sub.sourceUrl,
          isQuarantined: sub.isQuarantined,
          hasPasscode: sub.hasPasscode,
          hasHtmlCapture: Boolean(sub.rawHtmlStorageKey),
          linkedQuarantineId: qIds[0] ?? null,
          createdAt: sub.createdAt.toISOString(),
          updatedAt: sub.updatedAt.toISOString(),
        },
        parserProfile: parserRows[0] ?? null,
        latestSnapshot,
        tentativeSnapshot,
        finalDiff,
        snapshots,
        questions,
        auditLogs: auditRows.map((a) => ({
          ...a,
          createdAt: a.createdAt.toISOString(),
        })),
      });
    },
  )
  // --- Sandboxed HTML Preview (in-memory strip only; stored HTML untouched) ---
  .get(
    "/:id/html-preview",
    requireRole("KEY_MODERATOR", "SUPER_ADMIN"),
    async (c) => {
      const id = c.req.param("id");
      if (!uuidParamSchema.safeParse(id).success) {
        return c.json({ error: "Invalid submission UUID" }, 400);
      }

      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }

      const [sub] = await db
        .select({
          id: schema.submissions.id,
          rawHtmlStorageKey: schema.submissions.rawHtmlStorageKey,
        })
        .from(schema.submissions)
        .where(eq(schema.submissions.id, id))
        .limit(1);

      if (!sub) {
        return c.json({ error: "Candidate submission not found" }, 404);
      }
      if (!sub.rawHtmlStorageKey) {
        return c.json(
          { error: "No original HTML file is stored for this submission." },
          404,
        );
      }

      try {
        const rawHtml = await readUnstrippedCapture({
          storageKey: sub.rawHtmlStorageKey,
          encryptionKeyBase64: env.CAPTURE_ENCRYPTION_KEY,
        });
        c.header("Cache-Control", "no-store");
        c.header("X-Content-Type-Options", "nosniff");
        return c.json({
          id: sub.id,
          byteLength: Buffer.byteLength(rawHtml, "utf8"),
          sanitized: true as const,
          html: stripUntrustedHtmlForPreview(rawHtml),
        });
      } catch (err) {
        return c.json(
          {
            error:
              err instanceof Error
                ? `Could not read stored HTML: ${err.message}`
                : "Could not read stored HTML file",
          },
          404,
        );
      }
    },
  )
  // --- Download original unstripped HTML capture ---
  .get("/:id/html", requireRole("KEY_MODERATOR", "SUPER_ADMIN"), async (c) => {
    const id = c.req.param("id");
    if (!uuidParamSchema.safeParse(id).success) {
      return c.json({ error: "Invalid submission UUID" }, 400);
    }

    const db = getDb();
    if (!db) {
      return c.json({ error: "Database is not configured" }, 503);
    }

    const [sub] = await db
      .select({
        id: schema.submissions.id,
        rollNumber: schema.submissions.rollNumber,
        rawHtmlStorageKey: schema.submissions.rawHtmlStorageKey,
      })
      .from(schema.submissions)
      .where(eq(schema.submissions.id, id))
      .limit(1);

    if (!sub) {
      return c.json({ error: "Candidate submission not found" }, 404);
    }
    if (!sub.rawHtmlStorageKey) {
      return c.json(
        { error: "No original HTML file is stored for this submission." },
        404,
      );
    }

    try {
      const rawHtml = await readUnstrippedCapture({
        storageKey: sub.rawHtmlStorageKey,
        encryptionKeyBase64: env.CAPTURE_ENCRYPTION_KEY,
      });
      const safeRoll = sub.rollNumber.replace(/[^a-zA-Z0-9_-]/g, "_");
      return new Response(rawHtml, {
        status: 200,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Content-Disposition": `attachment; filename="candidate-${safeRoll}.html"`,
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
        },
      });
    } catch (err) {
      return c.json(
        {
          error:
            err instanceof Error
              ? `Could not read stored HTML: ${err.message}`
              : "Could not read stored HTML file",
        },
        404,
      );
    }
  })
  // --- Reset optional login passcode ---
  .post(
    "/:id/reset-passcode",
    requireRole("SUPPORT", "SUPER_ADMIN"),
    defineHandler({ json: candidatePasscodeResetSchema })(
      async (c, { json }) => {
        const id = c.req.param("id");
        if (!id || !uuidParamSchema.safeParse(id).success) {
          return c.json({ error: "Invalid submission UUID" }, 400);
        }

        const db = getDb();
        if (!db) {
          return c.json({ error: "Database is not configured" }, 503);
        }

        const actor = getAuthUser(c);
        const requestId = c.res.headers.get("x-request-id") ?? null;

        const updated = await db.transaction(async (tx) => {
          const [existing] = await tx
            .select({
              id: schema.submissions.id,
              rollNumber: schema.submissions.rollNumber,
              hasPasscode: sql<boolean>`${schema.submissions.passwordHash} IS NOT NULL`,
            })
            .from(schema.submissions)
            .where(eq(schema.submissions.id, id))
            .limit(1);

          if (!existing) return null;

          await tx
            .update(schema.submissions)
            .set({ passwordHash: null, updatedAt: new Date() })
            .where(eq(schema.submissions.id, id));

          await tx.insert(schema.auditLogs).values({
            actorUserId: actor.id,
            actorRole: toAdminRole(actor.role),
            action: "CANDIDATE_PASSCODE_RESET",
            targetType: "submission",
            targetId: id,
            beforeJson: { hasPasscode: existing.hasPasscode },
            afterJson: { hasPasscode: false, reason: json.reason },
            requestId,
          });

          return { id: existing.id, hasPasscode: false };
        });

        if (!updated) {
          return c.json({ error: "Candidate submission not found" }, 404);
        }

        return c.json(updated);
      },
    ),
  )
  // --- Update candidate profile & exam extra fields ---
  .patch(
    "/:id/profile",
    requireRole("SUPPORT", "SUPER_ADMIN"),
    defineHandler({ json: candidateProfileUpdateSchema })(
      async (c, { json }) => {
        const id = c.req.param("id");
        if (!id || !uuidParamSchema.safeParse(id).success) {
          return c.json({ error: "Invalid submission UUID" }, 400);
        }

        const db = getDb();
        if (!db) {
          return c.json({ error: "Database is not configured" }, 503);
        }

        const actor = getAuthUser(c);
        const requestId = c.res.headers.get("x-request-id") ?? null;

        const updated = await db.transaction(async (tx) => {
          const [existing] = await tx
            .select({
              id: schema.submissions.id,
              examCycleId: schema.submissions.examCycleId,
              rollNumber: schema.submissions.rollNumber,
              shiftKey: schema.submissions.shiftKey,
              isVerified: schema.submissions.isVerified,
              isQuarantined: schema.submissions.isQuarantined,
              isPartial: schema.submissions.isPartial,
              verticalCategory: schema.submissions.verticalCategory,
              horizontalCategory: schema.submissions.horizontalCategory,
              gender: schema.submissions.gender,
              regionCode: schema.submissions.regionCode,
              paperLanguage: schema.submissions.paperLanguage,
              extraFields: schema.submissions.extraFields,
            })
            .from(schema.submissions)
            .where(eq(schema.submissions.id, id))
            .limit(1);

          if (!existing) return null;

          const [row] = await tx
            .update(schema.submissions)
            .set({
              ...(json.verticalCategory !== undefined
                ? { verticalCategory: json.verticalCategory }
                : {}),
              ...(json.horizontalCategory !== undefined
                ? { horizontalCategory: json.horizontalCategory }
                : {}),
              ...(json.gender !== undefined ? { gender: json.gender } : {}),
              ...(json.regionCode !== undefined
                ? { regionCode: json.regionCode }
                : {}),
              ...(json.paperLanguage !== undefined
                ? { paperLanguage: json.paperLanguage }
                : {}),
              ...(json.extraFields !== undefined
                ? { extraFields: json.extraFields }
                : {}),
              updatedAt: new Date(),
            })
            .where(eq(schema.submissions.id, id))
            .returning({
              id: schema.submissions.id,
              examCycleId: schema.submissions.examCycleId,
              rollNumber: schema.submissions.rollNumber,
              verticalCategory: schema.submissions.verticalCategory,
              horizontalCategory: schema.submissions.horizontalCategory,
              gender: schema.submissions.gender,
              regionCode: schema.submissions.regionCode,
              paperLanguage: schema.submissions.paperLanguage,
              extraFields: schema.submissions.extraFields,
              updatedAt: schema.submissions.updatedAt,
            });

          if (row) {
            await shiftSubmissionHistogramBucket(tx, {
              submissionId: id,
              examCycleId: existing.examCycleId,
              shiftKey: existing.shiftKey,
              isVerified: existing.isVerified,
              isQuarantined: existing.isQuarantined,
              isPartial: existing.isPartial,
              oldVertical: existing.verticalCategory,
              oldGender: existing.gender,
              newVertical: row.verticalCategory,
              newGender: row.gender,
            });
          }

          await tx.insert(schema.auditLogs).values({
            actorUserId: actor.id,
            actorRole: toAdminRole(actor.role),
            action: "CANDIDATE_PROFILE_UPDATE",
            targetType: "submission",
            targetId: id,
            beforeJson: existing as unknown as Record<string, unknown>,
            afterJson: {
              ...(row as unknown as Record<string, unknown>),
              reason: json.reason,
            },
            requestId,
          });

          return row;
        });

        if (!updated) {
          return c.json({ error: "Candidate submission not found" }, 404);
        }

        await publishCacheInvalidation(
          CACHE_INVALIDATION_CHANNELS.analytics,
          updated.examCycleId,
        );

        return c.json({ candidate: updated });
      },
    ),
  )
  // --- Legacy tag update route (preserved for backward compatibility) ---
  .patch(
    "/:submissionId/tags",
    requireRole("SUPPORT", "SUPER_ADMIN"),
    defineHandler({ json: candidateTagUpdateSchema })(async (c, { json }) => {
      const submissionId = c.req.param("submissionId");
      if (!submissionId) {
        return c.json({ error: "submissionId is required" }, 400);
      }

      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }

      const actor = getAuthUser(c);
      const requestId = c.res.headers.get("x-request-id") ?? null;

      const updated = await db.transaction(async (tx) => {
        const [existing] = await tx
          .select({
            id: schema.submissions.id,
            examCycleId: schema.submissions.examCycleId,
            rollNumber: schema.submissions.rollNumber,
            verticalCategory: schema.submissions.verticalCategory,
            horizontalCategory: schema.submissions.horizontalCategory,
            regionCode: schema.submissions.regionCode,
            paperLanguage: schema.submissions.paperLanguage,
            extraFields: schema.submissions.extraFields,
          })
          .from(schema.submissions)
          .where(eq(schema.submissions.id, submissionId))
          .limit(1);

        if (!existing) return null;

        const [row] = await tx
          .update(schema.submissions)
          .set({
            ...(json.verticalCategory !== undefined
              ? { verticalCategory: json.verticalCategory }
              : {}),
            ...(json.horizontalCategory !== undefined
              ? { horizontalCategory: json.horizontalCategory }
              : {}),
            ...(json.regionCode !== undefined
              ? { regionCode: json.regionCode }
              : {}),
            ...(json.paperLanguage !== undefined
              ? { paperLanguage: json.paperLanguage }
              : {}),
            ...(json.extraFields !== undefined
              ? { extraFields: json.extraFields }
              : {}),
            updatedAt: new Date(),
          })
          .where(eq(schema.submissions.id, submissionId))
          .returning({
            id: schema.submissions.id,
            examCycleId: schema.submissions.examCycleId,
            rollNumber: schema.submissions.rollNumber,
            verticalCategory: schema.submissions.verticalCategory,
            horizontalCategory: schema.submissions.horizontalCategory,
            regionCode: schema.submissions.regionCode,
            paperLanguage: schema.submissions.paperLanguage,
            extraFields: schema.submissions.extraFields,
            updatedAt: schema.submissions.updatedAt,
          });

        await tx.insert(schema.auditLogs).values({
          actorUserId: actor.id,
          actorRole: toAdminRole(actor.role),
          action: "CANDIDATE_TAG_UPDATE",
          targetType: "submission",
          targetId: submissionId,
          beforeJson: existing as unknown as Record<string, unknown>,
          afterJson: {
            ...(row as unknown as Record<string, unknown>),
            reason: json.reason,
          },
          requestId,
        });

        return row;
      });

      if (!updated) {
        return c.json({ error: "Candidate submission not found" }, 404);
      }

      await publishCacheInvalidation(
        CACHE_INVALIDATION_CHANNELS.analytics,
        updated.examCycleId,
      );

      return c.json({ candidate: updated });
    }),
  )
  // --- Quarantine / Restore toggle ---
  .post(
    "/:id/quarantine-toggle",
    requireRole("KEY_MODERATOR", "SUPER_ADMIN"),
    defineHandler({ json: candidateQuarantineToggleSchema })(
      async (c, { json }) => {
        const id = c.req.param("id");
        if (!id || !uuidParamSchema.safeParse(id).success) {
          return c.json({ error: "Invalid submission UUID" }, 400);
        }

        const actor = getAuthUser(c);
        const requestId = c.res.headers.get("x-request-id") ?? null;
        const outcome = await toggleSingleCandidateQuarantine({
          submissionId: id,
          action: json.action,
          reason: json.reason,
          actor: { id: actor.id, role: toAdminRole(actor.role) },
          requestId,
        });

        if (!outcome.ok) {
          return c.json({ error: outcome.error }, outcome.status);
        }

        await publishCacheInvalidation(
          CACHE_INVALIDATION_CHANNELS.analytics,
          outcome.examCycleId,
        );

        return c.json({
          submissionId: id,
          isQuarantined: outcome.isQuarantined,
        });
      },
    ),
  )
  // --- Re-parse / Re-score single submission ---
  .post(
    "/:id/rescore",
    requireRole("KEY_MODERATOR", "SUPER_ADMIN"),
    async (c) => {
      const id = c.req.param("id");
      if (!uuidParamSchema.safeParse(id).success) {
        return c.json({ error: "Invalid submission UUID" }, 400);
      }

      let reason = "Manual re-score from Candidate Explorer";
      try {
        const body = (await c.req.json()) as { reason?: unknown };
        if (typeof body?.reason === "string" && body.reason.trim().length > 0) {
          reason = body.reason.trim().slice(0, 500);
        }
      } catch {
        // Optional body; use default audit reason.
      }

      const actor = getAuthUser(c);
      const requestId = c.res.headers.get("x-request-id") ?? null;
      const outcome = await rescoreSingleCandidate({
        submissionId: id,
        reason,
        actor: { id: actor.id, role: toAdminRole(actor.role) },
        requestId,
      });

      if (!outcome.ok) {
        return c.json({ error: outcome.error }, outcome.status);
      }

      await publishCacheInvalidation(
        CACHE_INVALIDATION_CHANNELS.analytics,
        outcome.examCycleId,
      );

      return c.json(outcome.result);
    },
  )
  // --- Explicit deletion ---
  .delete(
    "/:submissionId",
    requireRole("SUPPORT", "SUPER_ADMIN"),
    async (c) => {
      const submissionId = c.req.param("submissionId");
      if (!submissionId) {
        return c.json({ error: "submissionId is required" }, 400);
      }

      const db = getDb();
      if (!db) {
        return c.json({ error: "Database is not configured" }, 503);
      }

      const actor = getAuthUser(c);
      const requestId = c.res.headers.get("x-request-id") ?? null;

      const deleted = await db.transaction(async (tx) => {
        const [existing] = await tx
          .select({
            id: schema.submissions.id,
            examCycleId: schema.submissions.examCycleId,
            rollNumber: schema.submissions.rollNumber,
            candidateName: schema.submissions.candidateName,
            shiftKey: schema.submissions.shiftKey,
          })
          .from(schema.submissions)
          .where(eq(schema.submissions.id, submissionId))
          .limit(1);

        if (!existing) return null;

        await tx
          .delete(schema.questionScoreDiffs)
          .where(eq(schema.questionScoreDiffs.submissionId, submissionId));
        await tx
          .delete(schema.scoreSnapshots)
          .where(eq(schema.scoreSnapshots.submissionId, submissionId));
        await tx
          .delete(schema.quarantine)
          .where(eq(schema.quarantine.submissionId, submissionId));
        await tx
          .delete(schema.submissions)
          .where(eq(schema.submissions.id, submissionId));

        await tx.insert(schema.auditLogs).values({
          actorUserId: actor.id,
          actorRole: toAdminRole(actor.role),
          action: "CANDIDATE_RECORD_DELETE",
          targetType: "submission",
          targetId: submissionId,
          beforeJson: existing as unknown as Record<string, unknown>,
          afterJson: null,
          requestId,
        });

        return existing;
      });

      if (!deleted) {
        return c.json({ error: "Candidate submission not found" }, 404);
      }

      await publishCacheInvalidation(
        CACHE_INVALIDATION_CHANNELS.analytics,
        deleted.examCycleId,
      );

      return c.json({ deleted: true, submissionId: deleted.id });
    },
  );
