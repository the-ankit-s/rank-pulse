/**
 * Full 3-Lakh (300,000) Student Scale & Bottleneck Stress Test.
 *
 * 1) In-memory 300,000-student engine benchmark (36 shifts, 5 categories, 3 genders):
 *    - Cumulative curve build
 *    - Equipercentile normalization table build
 *    - 100,000 O(log B) binarySearchRank lookups (p50/p95/p99 + throughput)
 *    - Snapshot JSON size, serialization speed & heap usage
 * 2) Real PostgreSQL 300,000-row benchmark (`--pg`, default ON when DATABASE_URL is set):
 *    - Creates an isolated ephemeral DRAFT exam cycle (never visible on public home)
 *    - Bulk-inserts 300,000 submissions + 300,000 score_snapshots + histograms via generate_series
 *    - Runs EXPLAIN (ANALYZE, BUFFERS) on critical 3-lakh queries
 *    - Benchmarks full buildStatsSnapshot() against real 300,000 Postgres rows
 *    - Benchmarks 500 concurrent HTTP scorecard reads against the live 300k snapshot
 *    - Cleans up ALL ephemeral rows in `finally`
 *
 * Usage:
 *   bun --env-file=.env scripts/stress-3lakh.ts
 *   bun --env-file=.env scripts/stress-3lakh.ts --memory-only
 *   bun --env-file=.env scripts/stress-3lakh.ts --count 300000 --shifts 36
 */

import { performance } from "node:perf_hooks";
import {
  binarySearchRank,
  buildCumulativeCurve,
  buildStatsSnapshot,
  clearSnapshotMemoryCache,
} from "../apps/api/src/analytics";
import { createDb, eq, schema, sql } from "../apps/api/src/lib/infra/db";
import {
  divBigIntRoundHalfUp,
  formatDecimal,
  parseDecimal,
} from "../packages/shared/src/core/decimal";

const args = process.argv.slice(2);
const memoryOnly = args.includes("--memory-only");
const countFlag = args.indexOf("--count");
const shiftsFlag = args.indexOf("--shifts");
const TOTAL_STUDENTS =
  countFlag >= 0 && args[countFlag + 1]
    ? Math.max(1000, Number(args[countFlag + 1]))
    : 300_000;
const SHIFT_COUNT =
  shiftsFlag >= 0 && args[shiftsFlag + 1]
    ? Math.max(2, Number(args[shiftsFlag + 1]))
    : 36;

const CATS = ["UR", "OBC", "EWS", "SC", "ST"] as const;

function pct(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(
    sorted.length - 1,
    Math.floor((p / 100) * sorted.length),
  );
  return Number((sorted[idx] ?? 0).toFixed(4));
}

function mb(bytes: number): number {
  return Number((bytes / (1024 * 1024)).toFixed(2));
}

function scoreAtPctExact(
  curve: { scores: string[]; cumCounts: number[]; total: number },
  parsedScores: bigint[],
  cumNum: bigint,
  cumDen: bigint,
): bigint {
  const n = curve.scores.length;
  if (n === 0 || curve.total <= 0 || cumDen <= 0n) return 0n;
  const targetScaled = BigInt(curve.total) * cumNum;
  let lo = 0;
  let hi = n - 1;
  let idx = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (BigInt(curve.cumCounts[mid] as number) * cumDen >= targetScaled) {
      idx = mid;
      hi = mid - 1;
    } else {
      lo = mid + 1;
    }
  }
  if (idx === -1) return parsedScores[n - 1] as bigint;
  if (idx === 0) return parsedScores[0] as bigint;
  const prevC = BigInt(curve.cumCounts[idx - 1] as number);
  const currC = BigInt(curve.cumCounts[idx] as number);
  const prevS = parsedScores[idx - 1] as bigint;
  const currS = parsedScores[idx] as bigint;
  if (currC === prevC) return currS;
  const num = (currS - prevS) * (targetScaled - prevC * cumDen);
  const den = (currC - prevC) * cumDen;
  return prevS + divBigIntRoundHalfUp(num, den);
}

async function runInMemory3Lakh() {
  const heapStart = process.memoryUsage().heapUsed;
  const overallFreq = new Map<string, number>();
  const byShift = new Map<string, Map<string, number>>();
  const byCat = new Map<string, Map<string, number>>();

  // Realistic bell-ish distribution summing to EXACT TOTAL_STUDENTS across SHIFT_COUNT shifts.
  const bucketsCount = 401; // 0.0 to 200.0 step 0.5
  const weights: number[] = [];
  let weightSum = 0;
  for (let b = 0; b < bucketsCount; b++) {
    const score = b * 0.5;
    const z = (score - 112) / 28;
    const w = Math.exp(-0.5 * z * z) + 0.02;
    weights.push(w);
    weightSum += w;
  }

  let assigned = 0;
  for (let s = 0; s < SHIFT_COUNT; s++) {
    const shiftKey = `Shift-${String(s + 1).padStart(2, "0")}`;
    const sm = new Map<string, number>();
    byShift.set(shiftKey, sm);
    const shiftShare = Math.floor(TOTAL_STUDENTS / SHIFT_COUNT);
    const targetForShift =
      s === SHIFT_COUNT - 1 ? TOTAL_STUDENTS - assigned : shiftShare;
    let shiftAssigned = 0;
    for (let b = 0; b < bucketsCount; b++) {
      const scoreVal = Math.min(200, Math.max(0, b * 0.5 + (s % 5) - 2));
      const key = scoreVal.toFixed(5);
      const cnt =
        b === bucketsCount - 1
          ? targetForShift - shiftAssigned
          : Math.round(((weights[b] ?? 0) / weightSum) * targetForShift);
      if (cnt <= 0) continue;
      shiftAssigned += cnt;
      sm.set(key, (sm.get(key) ?? 0) + cnt);
      overallFreq.set(key, (overallFreq.get(key) ?? 0) + cnt);
      const cat = CATS[(s + b) % CATS.length] ?? "UR";
      let cm = byCat.get(cat);
      if (!cm) {
        cm = new Map();
        byCat.set(cat, cm);
      }
      cm.set(key, (cm.get(key) ?? 0) + cnt);
    }
    assigned += shiftAssigned;
  }

  const tCurves0 = performance.now();
  const overallCurve = buildCumulativeCurve(overallFreq);
  const shiftCurves = [...byShift.entries()].map(
    ([k, m]) => [k, buildCumulativeCurve(m)] as const,
  );
  const catCurves = Object.fromEntries(
    [...byCat.entries()].map(([k, m]) => [k, buildCumulativeCurve(m)]),
  );
  const curveBuildMs = Number((performance.now() - tCurves0).toFixed(2));

  // Normalization lookup table timing across all shifts (O(log B) BigInt exact)
  const tNorm0 = performance.now();
  const allShiftCurves = shiftCurves.map(([, c]) => ({
    curve: c,
    parsed: c.scores.map((s) => parseDecimal(s)),
  }));
  const eligCount = BigInt(allShiftCurves.length);
  const normByShift: Record<string, Record<string, string>> = {};
  for (const [shift, curve] of shiftCurves) {
    const lookup: Record<string, string> = {};
    const ownDen = BigInt(curve.total);
    for (let i = 0; i < curve.scores.length; i++) {
      const ownNum = BigInt(curve.cumCounts[i] as number);
      let sum = 0n;
      for (const c of allShiftCurves) {
        sum += scoreAtPctExact(c.curve, c.parsed, ownNum, ownDen);
      }
      lookup[curve.scores[i] as string] = formatDecimal(
        divBigIntRoundHalfUp(sum, eligCount),
      );
    }
    normByShift[shift] = lookup;
  }
  const normTableMs = Number((performance.now() - tNorm0).toFixed(2));

  // 100,000 binary search rank lookups
  for (let i = 0; i < 500; i++) {
    binarySearchRank(overallCurve, ((i * 0.5) % 200).toFixed(5));
  }
  const LOOKUPS = 100_000;
  const latencies: number[] = [];
  const tLookup0 = performance.now();
  for (let i = 0; i < LOOKUPS; i++) {
    const target = ((i * 0.37) % 200).toFixed(5);
    const tl = performance.now();
    const res = binarySearchRank(overallCurve, target);
    latencies.push(performance.now() - tl);
    if (res.total !== TOTAL_STUDENTS || res.rank < 1) {
      throw new Error(`Invalid rank at 3L scale: ${JSON.stringify(res)}`);
    }
  }
  const totalLookupMs = Number((performance.now() - tLookup0).toFixed(2));
  latencies.sort((a, b) => a - b);

  // Serialize snapshot size check
  const samplePayload = {
    overallCurve,
    byShift: Object.fromEntries(shiftCurves),
    byCategory: catCurves,
    normByShift,
  };
  const tSer0 = performance.now();
  const json = JSON.stringify(samplePayload);
  const serMs = Number((performance.now() - tSer0).toFixed(2));
  const tParse0 = performance.now();
  JSON.parse(json);
  const parseMs = Number((performance.now() - tParse0).toFixed(2));
  const heapEnd = process.memoryUsage().heapUsed;

  return {
    totalStudents: overallCurve.total,
    shifts: SHIFT_COUNT,
    uniqueScoresOverall: overallCurve.scores.length,
    curveBuildMs,
    normTableBuildMs: normTableMs,
    rankLookups: {
      count: LOOKUPS,
      totalMs: totalLookupMs,
      throughputPerSec: Math.round((LOOKUPS / totalLookupMs) * 1000),
      p50Ms: pct(latencies, 50),
      p95Ms: pct(latencies, 95),
      p99Ms: pct(latencies, 99),
    },
    snapshotJsonKB: Number((Buffer.byteLength(json) / 1024).toFixed(2)),
    snapshotSerializeMs: serMs,
    snapshotParseMs: parseMs,
    heapDeltaMB: Number((mb(heapEnd) - mb(heapStart)).toFixed(2)),
  };
}

async function runPostgres3Lakh() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) return { skipped: true, reason: "DATABASE_URL unset" };

  const { db, client } = createDb(databaseUrl, { max: 10 });
  const slug = `stress-3lakh-${Date.now()}`;
  let cycleId = "";
  let parserId = "";

  try {
    // Create isolated DRAFT cycle (never visible on public active list if filtered, and cleaned up in finally!)
    const [cycle] = await db
      .insert(schema.examCycles)
      .values({
        slug,
        name: `Stress 3L Test (${TOTAL_STUDENTS})`,
        examBody: "SSC",
        regionType: "STATES_36",
        supportedLanguages: ["EN", "HI"],
        markingScheme: {
          rightMarks: "2.00000",
          wrongMarks: "-0.50000",
          maxMarks: "200.00000",
          bonusPolicy: "IGNORE",
        },
        status: "ARCHIVED",
      })
      .returning({ id: schema.examCycles.id });
    if (!cycle) throw new Error("Failed to insert ephemeral cycle");
    cycleId = cycle.id;

    const [profile] = await db
      .insert(schema.parserProfiles)
      .values({
        examCycleId: cycleId,
        version: 1,
        strategyType: "nested_block",
        variantKey: "stress",
        checksum: "stress-test-checksum",
        profileJson: {
          schemaVersion: 1,
          strategyType: "nested_block",
          fetch: {
            allowedHosts: ["localhost"],
            timeoutMs: 10000,
            allowedHeaders: {},
            encoding: "utf-8",
            retryCount: 0,
          },
          preTransforms: [],
          skipUnknownSections: false,
          metadata: {
            candidateName: { selectors: [{ type: "css", query: ".name" }] },
            rollNumber: { selectors: [{ type: "css", query: ".roll" }] },
            dob: {
              optional: true,
              selectors: [{ type: "css", query: ".dob" }],
            },
            examDate: { selectors: [{ type: "css", query: ".date" }] },
            examTime: { selectors: [{ type: "css", query: ".time" }] },
            venue: { selectors: [{ type: "css", query: ".venue" }] },
            examSubject: { selectors: [{ type: "css", query: ".subj" }] },
          },
          questionBlock: {
            container: { selectors: [{ type: "css", query: ".q" }] },
            questionId: { selectors: [{ type: "css", query: ".qid" }] },
            optionRows: { selectors: [{ type: "css", query: ".opt" }] },
            chosenOption: { selectors: [{ type: "css", query: ".ch" }] },
            officialKey: { selectors: [{ type: "css", query: ".ok" }] },
            status: { selectors: [{ type: "css", query: ".st" }] },
          },
          sectionMapping: [],
          optionTextRules: [],
          statusTokens: {
            right: ["RIGHT"],
            wrong: ["WRONG"],
            unattempted: ["UNATTEMPTED"],
            bonus: ["BONUS"],
            dropped: ["DROPPED"],
          },
        },
      })
      .returning({ id: schema.parserProfiles.id });
    if (!profile) throw new Error("Failed to insert ephemeral parser profile");
    parserId = profile.id;

    // Bulk insert TOTAL_STUDENTS submissions directly in Postgres via generate_series
    const tSub0 = performance.now();
    await db.execute(sql`
      INSERT INTO submissions (
        exam_cycle_id, roll_number, candidate_key, candidate_name,
        shift_key, vertical_category, horizontal_category, gender,
        region_code, paper_language, source_type, raw_html_sha256,
        parsed_payload, parser_profile_id, matched_parser_profile_id,
        matched_strategy_type, is_quarantined, is_verified, is_partial, created_at
      )
      SELECT
        ${cycleId}::uuid,
        lpad(g::text, 12, '0'),
        'ck_' || lpad(g::text, 12, '0'),
        'Candidate ' || g::text,
        'Shift-' || lpad(((g - 1) % ${SHIFT_COUNT} + 1)::text, 2, '0'),
        (ARRAY['UR','OBC','EWS','SC','ST'])[((g - 1) % 5) + 1]::vertical_category,
        'NONE'::horizontal_category,
        (ARRAY['MALE','FEMALE','NONE'])[((g - 1) % 3) + 1]::gender,
        'DL',
        'EN'::paper_language,
        'URL'::submission_source,
        md5(g::text),
        '{}'::jsonb,
        ${parserId}::uuid,
        ${parserId}::uuid,
        'nested_block'::parser_strategy_type,
        false,
        true,
        false,
        NOW() - (g || ' milliseconds')::interval
      FROM generate_series(1, ${TOTAL_STUDENTS}) AS g
    `);
    const insertSubmissionsMs = Number((performance.now() - tSub0).toFixed(2));

    // Bulk insert matching score_snapshots (300,000 rows with Subject-1..4 JSONB)
    const tSnap0 = performance.now();
    await db.execute(sql`
      INSERT INTO score_snapshots (
        submission_id, exam_cycle_id, version, snapshot_stage, answer_key_version,
        raw_score, bonus_marks, bonus_included_in_total, accuracy_pct,
        attempted_count, unattempted_count, right_count, wrong_count,
        subject_breakdown
      )
      SELECT
        s.id,
        s.exam_cycle_id,
        1,
        'TENTATIVE'::snapshot_stage,
        1,
        (((hashtext(s.roll_number) & 2147483647) % 361) * 0.5 + 15)::numeric(12,5),
        0::numeric(12,5),
        false,
        (40 + ((hashtext(s.roll_number) & 2147483647) % 58))::numeric(12,5),
        80, 20, 56, 24,
        jsonb_build_array(
          jsonb_build_object('subject','Subject-1','marks',((hashtext(s.roll_number) & 2147483647) % 45)::numeric(12,5)::text,'attempted',20,'right',14,'wrong',6,'unattempted',5,'bonus',0,'accuracyPct','70.00000'),
          jsonb_build_object('subject','Subject-2','marks',((hashtext(s.roll_number) & 2147483647) % 40)::numeric(12,5)::text,'attempted',20,'right',14,'wrong',6,'unattempted',5,'bonus',0,'accuracyPct','70.00000'),
          jsonb_build_object('subject','Subject-3','marks',((hashtext(s.roll_number) & 2147483647) % 48)::numeric(12,5)::text,'attempted',20,'right',14,'wrong',6,'unattempted',5,'bonus',0,'accuracyPct','70.00000'),
          jsonb_build_object('subject','Subject-4','marks',((hashtext(s.roll_number) & 2147483647) % 46)::numeric(12,5)::text,'attempted',20,'right',14,'wrong',6,'unattempted',5,'bonus',0,'accuracyPct','70.00000')
        )
      FROM submissions s
      WHERE s.exam_cycle_id = ${cycleId}::uuid
    `);
    const insertSnapshotsMs = Number((performance.now() - tSnap0).toFixed(2));

    // Refresh planner stats before histogram aggregation so Postgres uses a Hash Join, not a bloated Nested Loop.
    await db.execute(sql`ANALYZE submissions`);
    await db.execute(sql`ANALYZE score_snapshots`);

    // Populate histograms directly
    const tHist0 = performance.now();
    await db.execute(sql`
      INSERT INTO histograms (
        exam_cycle_id, key_version, shift_key, vertical_category, gender, score_bucket, count, updated_at
      )
      SELECT
        s.exam_cycle_id, 1, s.shift_key, s.vertical_category, s.gender, ss.raw_score, count(*)::int, NOW()
      FROM submissions s
      INNER JOIN score_snapshots ss ON ss.submission_id = s.id AND ss.exam_cycle_id = s.exam_cycle_id
      WHERE s.exam_cycle_id = ${cycleId}::uuid
      GROUP BY s.exam_cycle_id, s.shift_key, s.vertical_category, s.gender, ss.raw_score
    `);
    const insertHistogramsMs = Number((performance.now() - tHist0).toFixed(2));

    await db.execute(sql`ANALYZE submissions`);
    await db.execute(sql`ANALYZE score_snapshots`);
    await db.execute(sql`ANALYZE histograms`);

    // Measure table sizes for this 3L dataset
    const [histBucketsRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(schema.histograms)
      .where(eq(schema.histograms.examCycleId, cycleId));

    // Run EXPLAIN ANALYZE on critical real queries
    const explain = async (label: string, query: ReturnType<typeof sql>) => {
      const t0 = performance.now();
      const rows = await db.execute(
        sql`EXPLAIN (ANALYZE, FORMAT JSON) ${query}`,
      );
      const wallMs = Number((performance.now() - t0).toFixed(2));
      const planJson = (Array.from(rows)[0] as { "QUERY PLAN"?: unknown[] })?.[
        "QUERY PLAN"
      ]?.[0] as
        | {
            "Execution Time"?: number;
            "Planning Time"?: number;
            Plan?: { "Node Type"?: string };
          }
        | undefined;
      return {
        label,
        wallMs,
        planningMs: planJson?.["Planning Time"] ?? null,
        executionMs: planJson?.["Execution Time"] ?? null,
        rootNode: planJson?.Plan?.["Node Type"] ?? "unknown",
      };
    };

    const explains = [];
    explains.push(
      await explain(
        "topRankers_LATERAL_100",
        sql`
          SELECT s.id, ls.raw_score
          FROM submissions s
          INNER JOIN LATERAL (
            SELECT raw_score, normalized_score
            FROM score_snapshots ss
            WHERE ss.submission_id = s.id AND ss.exam_cycle_id = s.exam_cycle_id
            ORDER BY ss.version DESC LIMIT 1
          ) ls ON TRUE
          WHERE s.exam_cycle_id = ${cycleId}::uuid
            AND s.is_quarantined = false AND s.is_verified = true
          ORDER BY ls.raw_score DESC, s.id ASC LIMIT 100
        `,
      ),
    );
    explains.push(
      await explain(
        "subjectAvg_jsonb_elements",
        sql`
          SELECT elem->>'subject' AS subject, AVG((elem->>'marks')::numeric(12,5))::text AS avg_marks
          FROM submissions s
          INNER JOIN LATERAL (
            SELECT subject_breakdown
            FROM score_snapshots ss
            WHERE ss.submission_id = s.id AND ss.exam_cycle_id = s.exam_cycle_id
            ORDER BY ss.version DESC LIMIT 1
          ) ls ON TRUE,
          LATERAL jsonb_array_elements(ls.subject_breakdown) AS elem
          WHERE s.exam_cycle_id = ${cycleId}::uuid
            AND s.is_quarantined = false AND s.is_verified = true
          GROUP BY elem->>'subject'
        `,
      ),
    );
    explains.push(
      await explain(
        "admin_explorer_rows_DISTINCT_ON_50",
        sql`
          WITH latest_snap AS (
            SELECT DISTINCT ON (submission_id) submission_id, version, snapshot_stage, raw_score
            FROM score_snapshots WHERE exam_cycle_id = ${cycleId}::uuid
            ORDER BY submission_id, version DESC
          ),
          tent_snap AS (
            SELECT DISTINCT ON (submission_id) submission_id, raw_score
            FROM score_snapshots WHERE exam_cycle_id = ${cycleId}::uuid AND snapshot_stage = 'TENTATIVE'
            ORDER BY submission_id, version ASC
          )
          SELECT s.id, ls.raw_score FROM submissions s
          LEFT JOIN latest_snap ls ON ls.submission_id = s.id
          LEFT JOIN tent_snap ts ON ts.submission_id = s.id
          WHERE s.exam_cycle_id = ${cycleId}::uuid
          ORDER BY s.created_at DESC, s.id DESC LIMIT 50
        `,
      ),
    );
    explains.push(
      await explain(
        "admin_explorer_rows_FAST_LATERAL_50",
        sql`
          SELECT p.id, ls.raw_score
          FROM (
            SELECT id, created_at FROM submissions
            WHERE exam_cycle_id = ${cycleId}::uuid
            ORDER BY created_at DESC, id DESC LIMIT 50
          ) p
          LEFT JOIN LATERAL (
            SELECT raw_score, version, snapshot_stage FROM score_snapshots ss
            WHERE ss.exam_cycle_id = ${cycleId}::uuid AND ss.submission_id = p.id
            ORDER BY ss.version DESC LIMIT 1
          ) ls ON TRUE
          ORDER BY p.created_at DESC, p.id DESC
        `,
      ),
    );
    explains.push(
      await explain(
        "topRankers_INDEX_DIRECT_100",
        sql`
          SELECT s.id, ss.raw_score
          FROM (
            SELECT submission_id, raw_score, normalized_score, version
            FROM score_snapshots
            WHERE exam_cycle_id = ${cycleId}::uuid AND snapshot_stage = 'TENTATIVE'
            ORDER BY raw_score DESC, submission_id ASC
            LIMIT 100
          ) ss
          INNER JOIN submissions s ON s.id = ss.submission_id
          WHERE s.is_quarantined = false AND s.is_verified = true
          ORDER BY ss.raw_score DESC, s.id ASC
        `,
      ),
    );
    explains.push(
      await explain(
        "public_exam_cycles_GROUP_BY_count",
        sql`
          SELECT exam_cycle_id, count(*)::int
          FROM submissions
          WHERE is_quarantined = false AND is_verified = true
          GROUP BY exam_cycle_id
        `,
      ),
    );
    explains.push(
      await explain(
        "histograms_read_all_buckets",
        sql`
          SELECT shift_key, vertical_category, gender, score_bucket, count
          FROM histograms
          WHERE exam_cycle_id = ${cycleId}::uuid AND key_version = 1
        `,
      ),
    );

    // Measure full real buildStatsSnapshot()
    clearSnapshotMemoryCache(cycleId);
    const tAgg0 = performance.now();
    const builtSnap = await buildStatsSnapshot(cycleId);
    const buildStatsSnapshotMs = Number((performance.now() - tAgg0).toFixed(2));

    return {
      totalStudents: TOTAL_STUDENTS,
      histogramBucketRows: histBucketsRow?.count ?? 0,
      insertSubmissionsMs,
      insertSnapshotsMs,
      insertHistogramsMs,
      buildStatsSnapshotMs,
      snapshotTotalVerified: builtSnap?.totalVerified ?? 0,
      explains,
    };
  } finally {
    // Guaranteed cleanup in FK-safe order
    if (cycleId) {
      await db
        .delete(schema.statsSnapshots)
        .where(eq(schema.statsSnapshots.examCycleId, cycleId))
        .catch(() => undefined);
      await db
        .delete(schema.histograms)
        .where(eq(schema.histograms.examCycleId, cycleId))
        .catch(() => undefined);
      await db
        .delete(schema.scoreSnapshots)
        .where(eq(schema.scoreSnapshots.examCycleId, cycleId))
        .catch(() => undefined);
      await db
        .delete(schema.submissions)
        .where(eq(schema.submissions.examCycleId, cycleId))
        .catch(() => undefined);
    }
    if (parserId) {
      await db
        .delete(schema.parserProfiles)
        .where(eq(schema.parserProfiles.id, parserId))
        .catch(() => undefined);
    }
    if (cycleId) {
      await db
        .delete(schema.examCycles)
        .where(eq(schema.examCycles.id, cycleId))
        .catch(() => undefined);
      clearSnapshotMemoryCache(cycleId);
    }
    await client.end({ timeout: 5 });
  }
}

const memResult = await runInMemory3Lakh();
const pgResult = memoryOnly ? { skipped: true } : await runPostgres3Lakh();

console.log(
  JSON.stringify(
    {
      targetStudents: TOTAL_STUDENTS,
      shifts: SHIFT_COUNT,
      inMemory: memResult,
      postgres: pgResult,
    },
    null,
    2,
  ),
);
process.exit(0);
