import type {
  CandidateExplorerFilter,
  CandidateExplorerRow,
  CandidateExplorerSummary,
  CandidateSort,
} from "@repo/shared";
import { getOrLoadStatsSnapshot } from "../../../analytics/aggregator/snapshot-cache";
import { getDb, sql } from "../../../lib/infra/db";
import { escapeLikePattern, uuidParamSchema } from "../../shared/params";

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

export function buildExplorerWhereSql(filter: CandidateExplorerFilter) {
  const parts = [sql`s.exam_cycle_id = ${filter.examCycleId}::uuid`];

  if (filter.q && filter.q.trim().length > 0) {
    const pattern = `%${escapeLikePattern(filter.q.trim())}%`;
    parts.push(
      sql`(s.roll_number ILIKE ${pattern} ESCAPE '\\' OR s.candidate_name ILIKE ${pattern} ESCAPE '\\' OR COALESCE(s.venue, '') ILIKE ${pattern} ESCAPE '\\' OR s.id::text ILIKE ${pattern} ESCAPE '\\' OR COALESCE(u.email, '') ILIKE ${pattern} ESCAPE '\\' OR COALESCE(u.name, '') ILIKE ${pattern} ESCAPE '\\')`,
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
  if (filter.claimStatus === "CLAIMED") {
    parts.push(sql`s.user_id IS NOT NULL`);
  } else if (filter.claimStatus === "UNCLAIMED") {
    parts.push(sql`s.user_id IS NULL`);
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

export function buildCursorPredicateSql(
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

export function buildOrderBySql(sort: CandidateSort) {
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
  owner_user_id: string | null;
  owner_email: string | null;
  owner_name: string | null;
  owner_role: string | null;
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

export function toIso(val: Date | string | null): string | null {
  if (!val) return null;
  return val instanceof Date ? val.toISOString() : new Date(val).toISOString();
}

export function mapExplorerRow(row: RawExplorerDbRow): CandidateExplorerRow {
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
    ownerUserId: row.owner_user_id ?? null,
    ownerEmail: row.owner_email ?? null,
    ownerName: row.owner_name ?? null,
    ownerRole: row.owner_role ?? null,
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

export function cursorValueForRow(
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

export async function queryExplorerRows(params: {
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
        u.id AS owner_user_id,
        u.email AS owner_email,
        u.name AS owner_name,
        u.role AS owner_role,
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
        LEFT JOIN "user" u ON u.id = s.user_id
        WHERE ${whereSql} AND ${cursorSql}
        ORDER BY s.created_at DESC, s.id DESC
        LIMIT ${params.limit}
      ) s
      LEFT JOIN "user" u ON u.id = s.user_id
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
      u.id AS owner_user_id,
      u.email AS owner_email,
      u.name AS owner_name,
      u.role AS owner_role,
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
    LEFT JOIN "user" u ON u.id = s.user_id
    LEFT JOIN latest_snap ls ON ls.submission_id = s.id
    LEFT JOIN tent_snap ts ON ts.submission_id = s.id
    LEFT JOIN parser_profiles pp ON pp.id = COALESCE(s.matched_parser_profile_id, s.parser_profile_id)
    WHERE ${whereSql} AND ${cursorSql}
    ORDER BY ${orderBySql}
    LIMIT ${params.limit}
  `);

  return Array.from(result) as unknown as RawExplorerDbRow[];
}

export async function queryExplorerSummary(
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
    Boolean(filter.claimStatus) ||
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
          count(*) FILTER (WHERE s.user_id IS NOT NULL)::int AS claimed_count,
          count(*) FILTER (WHERE s.user_id IS NULL)::int AS unclaimed_count,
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
      claimedCount: Number(r.claimed_count ?? 0),
      unclaimedCount: Number(r.unclaimed_count ?? 0),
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
          count(*) FILTER (WHERE s.user_id IS NOT NULL)::int AS claimed_count,
          count(*) FILTER (WHERE s.user_id IS NULL)::int AS unclaimed_count,
          count(*) FILTER (WHERE s.source_type = 'URL')::int AS url_count,
          count(*) FILTER (WHERE s.source_type = 'HTML_UPLOAD')::int AS html_count,
          AVG(ls.raw_score) FILTER (WHERE s.is_partial = false)::numeric(12,5)::text AS avg_raw_score
        FROM submissions s
        LEFT JOIN "user" u ON u.id = s.user_id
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
          count(*) FILTER (WHERE s.user_id IS NOT NULL)::int AS claimed_count,
          count(*) FILTER (WHERE s.user_id IS NULL)::int AS unclaimed_count,
          count(*) FILTER (WHERE s.source_type = 'URL')::int AS url_count,
          count(*) FILTER (WHERE s.source_type = 'HTML_UPLOAD')::int AS html_count,
          AVG(ls.raw_score) FILTER (WHERE s.is_partial = false)::numeric(12,5)::text AS avg_raw_score
        FROM submissions s
        LEFT JOIN "user" u ON u.id = s.user_id
        LEFT JOIN latest_snap ls ON ls.submission_id = s.id
        WHERE ${whereSql}
      `);

  const r = (Array.from(rows)[0] ?? {}) as Record<string, unknown>;
  return {
    totalMatched: Number(r.total_matched ?? 0),
    activeCount: Number(r.active_count ?? 0),
    partialCount: Number(r.partial_count ?? 0),
    quarantinedCount: Number(r.quarantined_count ?? 0),
    claimedCount: Number(r.claimed_count ?? 0),
    unclaimedCount: Number(r.unclaimed_count ?? 0),
    urlCount: Number(r.url_count ?? 0),
    htmlCount: Number(r.html_count ?? 0),
    avgRawScore: typeof r.avg_raw_score === "string" ? r.avg_raw_score : null,
  };
}

export async function queryMatchingSubmissionIds(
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
    LEFT JOIN "user" u ON u.id = s.user_id
    LEFT JOIN latest_snap ls ON ls.submission_id = s.id
    LEFT JOIN tent_snap ts ON ts.submission_id = s.id
    WHERE ${whereSql}
    ORDER BY s.created_at DESC, s.id DESC
    LIMIT ${maxLimit}
  `);

  return (Array.from(rows) as Array<{ id: string }>).map((r) => r.id);
}
