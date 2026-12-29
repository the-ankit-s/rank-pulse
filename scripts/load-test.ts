import { randomUUID } from "node:crypto";
import { rm } from "node:fs/promises";
import { resolve } from "node:path";
import { createDb } from "../packages/db/src/index.ts";

const DEFAULT_BASE_URL = "http://localhost:3001";
const DEFAULT_CYCLE_ID = "00000000-0000-4000-8000-000000000101";
const DEFAULT_CONCURRENCY = 500;
const DEFAULT_SHIFT_KEY = "2026-09-12|09:00 AM - 10:00 AM";
const MAX_HTML_BYTES = 2 * 1024 * 1024;

interface CliOptions {
  baseUrl: string;
  cycleId: string;
  concurrency: number;
  shiftKey: string;
  ephemeral: boolean;
  noCleanup: boolean;
  timeoutMs: number;
}

function parseArgs(argv: string[]): CliOptions {
  const opts: CliOptions = {
    baseUrl: DEFAULT_BASE_URL,
    cycleId: DEFAULT_CYCLE_ID,
    concurrency: DEFAULT_CONCURRENCY,
    shiftKey: DEFAULT_SHIFT_KEY,
    ephemeral: false,
    noCleanup: false,
    timeoutMs: 30_000,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = argv[i + 1];
    if (arg === "--base-url" && next) {
      opts.baseUrl = next.replace(/\/+$/, "");
      i++;
    } else if (arg === "--cycle-id" && next) {
      opts.cycleId = next;
      i++;
    } else if (arg === "--concurrency" && next) {
      const parsed = Number.parseInt(next, 10);
      if (!Number.isInteger(parsed) || parsed < 1) {
        throw new Error(`Invalid --concurrency value: ${next}`);
      }
      opts.concurrency = parsed;
      i++;
    } else if (arg === "--shift-key" && next) {
      opts.shiftKey = next;
      i++;
    } else if (arg === "--timeout-ms" && next) {
      const parsed = Number.parseInt(next, 10);
      if (!Number.isInteger(parsed) || parsed < 100) {
        throw new Error(`Invalid --timeout-ms value: ${next}`);
      }
      opts.timeoutMs = parsed;
      i++;
    } else if (arg === "--ephemeral") {
      opts.ephemeral = true;
    } else if (arg === "--no-cleanup") {
      opts.noCleanup = true;
    } else if (arg === "--help" || arg === "-h") {
      console.log(`Usage: bun --env-file=.env scripts/load-test.ts [options]
  --concurrency <n>   Number of concurrent requests (default: ${DEFAULT_CONCURRENCY})
  --base-url <url>    API base URL (default: ${DEFAULT_BASE_URL})
  --cycle-id <uuid>   Target exam cycle UUID (default: ${DEFAULT_CYCLE_ID})
  --shift-key <str>   Shift key for objection/histogram filters (default: "${DEFAULT_SHIFT_KEY}")
  --ephemeral         Create and clean up an isolated ephemeral test exam cycle
  --no-cleanup        Skip deleting synthetic load-test submissions after run
  --timeout-ms <ms>   Per-request fetch timeout in ms (default: 30000)`);
      process.exit(0);
    }
  }

  return opts;
}

function buildSyntheticResponseSheetHtml(params: {
  rollNumber: string;
  candidateName: string;
  examDate: string;
  examTime: string;
  questionCount?: number;
}): string {
  const count = params.questionCount ?? 100;
  const sections = [
    "General Intelligence and Reasoning",
    "General Awareness",
    "Quantitative Aptitude",
    "English Comprehension",
  ];
  const blocks: string[] = [];
  for (let i = 1; i <= count; i++) {
    const sec = sections[(i - 1) % sections.length] ?? sections[0];
    const isRight = i % 3 !== 0;
    const isUnattempted = i % 11 === 0;
    const chosen = isUnattempted ? "--" : isRight ? "1" : "2";
    const status = isUnattempted
      ? "Not Attempted"
      : isRight
        ? "Right"
        : "Wrong";
    blocks.push(
      `<div class="question-pnl"><div class="qid">Q.ID: ${9000 + i}</div><div class="section-name">${sec}</div><ul class="opts"><li class="opt">A. Alpha ${i}</li><li class="opt">B. Beta ${i}</li></ul><div class="chosen">${chosen}</div><div class="official-key">1</div><div class="status">${status}</div></div>`,
    );
  }
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Load Test Sheet</title></head><body><div id="response-sheet-root" data-checksum="SHA256:loadtest-${params.rollNumber}"><table><tr><td>Candidate Name</td><td>${params.candidateName}</td></tr><tr><td>Roll Number</td><td>${params.rollNumber}</td></tr><tr><td>DOB</td><td data-field="dob">1999-01-15</td></tr></table><span class="exam-date">${params.examDate}</span><span class="exam-time">${params.examTime}</span><span class="venue">Load Test Center</span><span class="exam-subject">SSC CGL Tier 1</span>${blocks.join("")}</div></body></html>`;
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((p / 100) * sorted.length) - 1),
  );
  return Number((sorted[idx] ?? 0).toFixed(2));
}

function formatMB(bytes: number): string {
  return (bytes / (1024 * 1024)).toFixed(2);
}

interface RequestResult {
  endpoint: string;
  durationMs: number;
  status: number | null;
  error?: string;
}

interface StatusCounts {
  s2xx: number;
  s4xx: number;
  s429: number;
  s5xx: number;
  networkErrors: number;
  other: number;
}

function emptyCounts(): StatusCounts {
  return { s2xx: 0, s4xx: 0, s429: 0, s5xx: 0, networkErrors: 0, other: 0 };
}

function recordStatus(counts: StatusCounts, status: number | null): void {
  if (status === null) {
    counts.networkErrors++;
  } else if (status >= 200 && status < 300) {
    counts.s2xx++;
  } else if (status === 429) {
    counts.s429++;
  } else if (status >= 400 && status < 500) {
    counts.s4xx++;
  } else if (status >= 500 && status < 600) {
    counts.s5xx++;
  } else {
    counts.other++;
  }
}

function summarizeLatencies(latencies: number[]) {
  const sorted = [...latencies].sort((a, b) => a - b);
  return {
    p50: percentile(sorted, 50),
    p95: percentile(sorted, 95),
    p99: percentile(sorted, 99),
    max:
      sorted.length > 0
        ? Number((sorted[sorted.length - 1] ?? 0).toFixed(2))
        : 0,
  };
}

async function createEphemeralCycle(
  dbClient: ReturnType<typeof createDb>["client"],
): Promise<{ cycleId: string; profileId: string }> {
  const cycleId = randomUUID();
  const profileId = randomUUID();
  const slug = `loadtest-ephemeral-${cycleId.slice(0, 8)}`;

  const profileJson = {
    schemaVersion: 1,
    fetch: {
      allowedHosts: ["ssc.digialm.com"],
      timeoutMs: 5000,
      allowedHeaders: {},
    },
    metadata: {
      candidateName: {
        selectors: [
          { type: "xpath", expr: "//tr[contains(.,'Candidate Name')]/td[2]" },
        ],
        regexGroup: 1,
      },
      rollNumber: {
        selectors: [
          { type: "xpath", expr: "//tr[contains(.,'Roll Number')]/td[2]" },
        ],
        regexGroup: 1,
      },
      dob: {
        selectors: [{ type: "xpath", expr: "//td[@data-field='dob']" }],
        regexGroup: 1,
      },
      examDate: {
        selectors: [{ type: "css", expr: ".exam-date" }],
        regexGroup: 1,
      },
      examTime: {
        selectors: [{ type: "css", expr: ".exam-time" }],
        regexGroup: 1,
      },
      venue: { selectors: [{ type: "css", expr: ".venue" }], regexGroup: 1 },
      examSubject: {
        selectors: [{ type: "css", expr: ".exam-subject" }],
        regexGroup: 1,
      },
    },
    questionBlock: {
      container: {
        selectors: [{ type: "css", expr: ".question-pnl" }],
        regexGroup: 1,
      },
      questionId: {
        selectors: [{ type: "css", expr: ".qid" }],
        regex: "(\\d+)",
        regexGroup: 1,
      },
      section: {
        selectors: [{ type: "css", expr: ".section-name" }],
        regexGroup: 1,
      },
      chosenOption: {
        selectors: [{ type: "css", expr: ".chosen" }],
        regexGroup: 1,
      },
      officialKey: {
        selectors: [{ type: "css", expr: ".official-key" }],
        regexGroup: 1,
      },
      optionTexts: {
        selectors: [{ type: "css", expr: "li.opt" }],
        regexGroup: 1,
      },
      statusToken: {
        selectors: [{ type: "css", expr: ".status" }],
        regexGroup: 1,
      },
    },
    tokenMap: {
      right: ["Right"],
      wrong: ["Wrong"],
      unattempted: ["--", "Not Attempted"],
      bonus: ["Bonus"],
      dropped: ["Dropped"],
    },
    sectionMap: {
      "General Intelligence and Reasoning": "Subject-1",
      "General Awareness": "Subject-2",
      "Quantitative Aptitude": "Subject-3",
      "English Comprehension": "Subject-4",
    },
    optionNormalizer: { trim: true, collapseWhitespace: true, caseFold: true },
    integrity: {
      requiredMarkers: ["response-sheet-root"],
      checksumSelector: { type: "css", expr: "[data-checksum]" },
      rejectScriptTags: true,
    },
    expectedQuestionCount: 100,
  };

  await dbClient.begin(async (tx) => {
    await tx`
      INSERT INTO exam_cycles (
        id, slug, name, exam_body, region_type, supported_languages, marking_scheme,
        tie_breaker_sequence, extra_fields_schema, allowed_hosts, challenge_fee_inr,
        parse_failure_threshold_pct, status
      ) VALUES (
        ${cycleId},
        ${slug},
        ${"Load Test Ephemeral Cycle"},
        ${"SSC"},
        ${"STATES_36"},
        ${JSON.stringify(["EN", "HI"])}::jsonb,
        ${JSON.stringify({ rightMarks: "2.00000", wrongMarks: "0.50000", maxMarks: "200.00000", bonusPolicy: "EXCLUDE_FROM_TOTAL" })}::jsonb,
        ${JSON.stringify([
          { order: 1, rule: "SECTION_SCORE", subject: "Subject-3" },
          { order: 2, rule: "DOB_OLDER_FIRST" },
          { order: 3, rule: "ALPHABETICAL_NAME" },
        ])}::jsonb,
        ${JSON.stringify([])}::jsonb,
        ${JSON.stringify(["ssc.digialm.com"])}::jsonb,
        ${100},
        ${"2.00000"},
        ${"ACTIVE"}
      )
    `;

    await tx`
      INSERT INTO parser_profiles (
        id, exam_cycle_id, version, profile_json, checksum, fixture_pass_count, fixture_total_count, notes
      ) VALUES (
        ${profileId},
        ${cycleId},
        ${1},
        ${JSON.stringify(profileJson)}::jsonb,
        ${"loadtest-ephemeral-checksum"},
        ${1},
        ${1},
        ${"Temporary load-test parser profile"}
      )
    `;

    await tx`
      UPDATE exam_cycles
      SET active_parser_profile_id = ${profileId}
      WHERE id = ${cycleId}
    `;
  });

  return { cycleId, profileId };
}

async function cleanupTestArtifacts(params: {
  dbClient: ReturnType<typeof createDb>["client"];
  cycleId: string;
  rollPrefix: string;
  ephemeral: boolean;
}) {
  const { dbClient, cycleId, rollPrefix, ephemeral } = params;
  const deleted = {
    quarantine: 0,
    scoreSnapshots: 0,
    submissions: 0,
    parserProfiles: 0,
    examCycles: 0,
    captureFilesRemoved: [] as string[],
  };

  const captureKeys: string[] = [];

  await dbClient.begin(async (tx) => {
    if (ephemeral) {
      const subCaps = await tx`
        SELECT raw_html_storage_key FROM submissions
        WHERE exam_cycle_id = ${cycleId} AND raw_html_storage_key IS NOT NULL
      `;
      const qCaps = await tx`
        SELECT raw_html_storage_key FROM quarantine
        WHERE exam_cycle_id = ${cycleId} AND raw_html_storage_key IS NOT NULL
      `;
      for (const row of [...subCaps, ...qCaps]) {
        if (typeof row.raw_html_storage_key === "string") {
          captureKeys.push(row.raw_html_storage_key);
        }
      }

      const qDel =
        await tx`DELETE FROM quarantine WHERE exam_cycle_id = ${cycleId} RETURNING id`;
      const sDel =
        await tx`DELETE FROM score_snapshots WHERE exam_cycle_id = ${cycleId} RETURNING id`;
      const subDel =
        await tx`DELETE FROM submissions WHERE exam_cycle_id = ${cycleId} RETURNING id`;
      await tx`UPDATE exam_cycles SET active_parser_profile_id = NULL WHERE id = ${cycleId}`;
      const pDel =
        await tx`DELETE FROM parser_profiles WHERE exam_cycle_id = ${cycleId} RETURNING id`;
      const cDel =
        await tx`DELETE FROM exam_cycles WHERE id = ${cycleId} RETURNING id`;

      deleted.quarantine = qDel.length;
      deleted.scoreSnapshots = sDel.length;
      deleted.submissions = subDel.length;
      deleted.parserProfiles = pDel.length;
      deleted.examCycles = cDel.length;
    } else {
      const pattern = `${rollPrefix}%`;
      const targetSubs = await tx`
        SELECT id, raw_html_storage_key FROM submissions
        WHERE exam_cycle_id = ${cycleId} AND roll_number LIKE ${pattern}
      `;
      const subIds = targetSubs.map((r) => String(r.id));
      for (const row of targetSubs) {
        if (typeof row.raw_html_storage_key === "string") {
          captureKeys.push(row.raw_html_storage_key);
        }
      }

      if (subIds.length > 0) {
        const qDel = await tx`
          DELETE FROM quarantine
          WHERE exam_cycle_id = ${cycleId} AND (submission_id = ANY(${subIds}::uuid[]) OR roll_number LIKE ${pattern})
          RETURNING id, raw_html_storage_key
        `;
        for (const row of qDel) {
          if (typeof row.raw_html_storage_key === "string") {
            captureKeys.push(row.raw_html_storage_key);
          }
        }
        const sDel = await tx`
          DELETE FROM score_snapshots
          WHERE exam_cycle_id = ${cycleId} AND submission_id = ANY(${subIds}::uuid[])
          RETURNING id
        `;
        const subDel = await tx`
          DELETE FROM submissions
          WHERE id = ANY(${subIds}::uuid[])
          RETURNING id
        `;
        deleted.quarantine = qDel.length;
        deleted.scoreSnapshots = sDel.length;
        deleted.submissions = subDel.length;
      } else {
        const qDel = await tx`
          DELETE FROM quarantine
          WHERE exam_cycle_id = ${cycleId} AND roll_number LIKE ${pattern}
          RETURNING id, raw_html_storage_key
        `;
        for (const row of qDel) {
          if (typeof row.raw_html_storage_key === "string") {
            captureKeys.push(row.raw_html_storage_key);
          }
        }
        deleted.quarantine = qDel.length;
      }
    }
  });

  const captureRoot = resolve(process.cwd(), ".private-captures");
  for (const key of new Set(captureKeys)) {
    const filePath = resolve(captureRoot, key);
    if (filePath.startsWith(captureRoot)) {
      await rm(filePath, { force: true }).catch(() => {});
      deleted.captureFilesRemoved.push(key);
    }
  }
  if (ephemeral) {
    await rm(resolve(captureRoot, cycleId), {
      recursive: true,
      force: true,
    }).catch(() => {});
  }

  return deleted;
}

const CATEGORIES = ["UR", "OBC", "EWS", "SC", "ST"] as const;
const HISTOGRAM_STEPS = ["0.50000", "1.00000", "2.00000", "5.00000"] as const;
const HISTOGRAM_MODES = ["raw", "normalized"] as const;
const SHIFT_KEYS = [
  "2026-09-12|09:00 AM - 10:00 AM",
  "2026-09-12|02:00 PM - 03:00 PM",
  "2026-09-13|09:00 AM - 10:00 AM",
] as const;

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const runId = randomUUID().slice(0, 8);
  const rollPrefix = `LT${runId}`;
  const dbUrl = process.env.DATABASE_URL;
  const dbHandle = dbUrl ? createDb(dbUrl, { max: 2 }) : null;

  let activeCycleId = opts.cycleId;
  if (opts.ephemeral) {
    if (!dbHandle) {
      throw new Error("DATABASE_URL is required when using --ephemeral");
    }
    const created = await createEphemeralCycle(dbHandle.client);
    activeCycleId = created.cycleId;
  }

  const encodedShift = encodeURIComponent(opts.shiftKey);
  const memBefore = process.memoryUsage();
  const samplePayloadHtml = buildSyntheticResponseSheetHtml({
    rollNumber: `${rollPrefix}0000`,
    candidateName: "Load Test Candidate",
    examDate: "2026-09-12",
    examTime: "09:00 AM - 10:00 AM",
    questionCount: 100,
  });
  const sampleBytes = Buffer.byteLength(samplePayloadHtml, "utf8");
  if (sampleBytes >= MAX_HTML_BYTES) {
    throw new Error(
      `Synthetic HTML payload exceeds 2 MB (${sampleBytes} bytes)`,
    );
  }

  let cleanupReport: Awaited<ReturnType<typeof cleanupTestArtifacts>> | null =
    null;

  try {
    const startWall = performance.now();

    const tasks: Promise<RequestResult>[] = Array.from(
      { length: opts.concurrency },
      async (_, i): Promise<RequestResult> => {
        const slot = i % 10;
        const category = CATEGORIES[i % CATEGORIES.length] ?? "UR";
        const step = HISTOGRAM_STEPS[i % HISTOGRAM_STEPS.length] ?? "0.50000";
        const mode = HISTOGRAM_MODES[i % HISTOGRAM_MODES.length] ?? "raw";
        const shiftKey =
          i % 2 === 0
            ? opts.shiftKey
            : (SHIFT_KEYS[i % SHIFT_KEYS.length] ?? opts.shiftKey);
        const shiftEncoded = encodeURIComponent(shiftKey);
        const score = `${(100 + (i % 60)).toFixed(5)}`;

        let endpoint = "";
        let url = "";
        let init: RequestInit = {};
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), opts.timeoutMs);

        try {
          if (slot === 0) {
            endpoint = "GET /health/ready";
            url = `${opts.baseUrl}/health/ready`;
            init = { method: "GET", signal: controller.signal };
          } else if (slot === 1) {
            endpoint = "GET /api/analytics/presets";
            url = `${opts.baseUrl}/api/analytics/presets`;
            init = { method: "GET", signal: controller.signal };
          } else if (slot === 2 || slot === 3) {
            endpoint = "GET /api/analytics/:cycleId/objections";
            url = `${opts.baseUrl}/api/analytics/${activeCycleId}/objections?shiftKey=${encodedShift}`;
            init = { method: "GET", signal: controller.signal };
          } else if (slot === 4 || slot === 5 || slot === 6) {
            endpoint = "GET /api/analytics/:cycleId/histogram";
            url = `${opts.baseUrl}/api/analytics/${activeCycleId}/histogram?mode=${mode}&step=${step}&score=${score}&shiftKey=${shiftEncoded}&verticalCategory=${category}`;
            init = { method: "GET", signal: controller.signal };
          } else if (slot === 7 || slot === 8) {
            endpoint = "POST /api/analytics/:cycleId/tie-breaker-preview";
            url = `${opts.baseUrl}/api/analytics/${activeCycleId}/tie-breaker-preview`;
            init = {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({
                candidates: [
                  {
                    rollNumber: `${rollPrefix}A${i}`,
                    candidateName: "Ananya Sharma",
                    dob: "1998-04-12",
                    score: "152.50000",
                    negativeMarks: "4.00000",
                    sectionScores: { "Subject-3": "45.00000" },
                  },
                  {
                    rollNumber: `${rollPrefix}B${i}`,
                    candidateName: "Vikram Singh",
                    dob: "1997-08-22",
                    score: "152.50000",
                    negativeMarks: "3.50000",
                    sectionScores: { "Subject-3": "45.00000" },
                  },
                ],
              }),
              signal: controller.signal,
            };
          } else {
            endpoint = "POST /api/submissions/upload";
            url = `${opts.baseUrl}/api/submissions/upload`;
            const roll = `${rollPrefix}${String(i).padStart(5, "0")}`;
            const html = buildSyntheticResponseSheetHtml({
              rollNumber: roll,
              candidateName: `LoadTest User ${i}`,
              examDate: "2026-09-12",
              examTime: "09:00 AM - 10:00 AM",
              questionCount: 100,
            });
            const form = new FormData();
            form.append("examCycleId", activeCycleId);
            form.append("verticalCategory", category);
            form.append("horizontalCategory", "NONE");
            form.append("gender", "NONE");
            form.append("paperLanguage", "EN");
            form.append(
              "file",
              new File([html], `${roll}.html`, { type: "text/html" }),
            );
            init = { method: "POST", body: form, signal: controller.signal };
          }

          const t0 = performance.now();
          const res = await fetch(url, init);
          await res.arrayBuffer();
          const durationMs = performance.now() - t0;
          return { endpoint, durationMs, status: res.status };
        } catch (err) {
          return {
            endpoint,
            durationMs: 0,
            status: null,
            error: err instanceof Error ? err.message : String(err),
          };
        } finally {
          clearTimeout(timer);
        }
      },
    );

    const results = await Promise.all(tasks);
    const totalDurationMs = performance.now() - startWall;
    const memAfter = process.memoryUsage();

    const overallCounts = emptyCounts();
    const overallLatencies: number[] = [];
    const byEndpoint = new Map<
      string,
      { counts: StatusCounts; latencies: number[] }
    >();
    const errorSamples: string[] = [];

    for (const r of results) {
      recordStatus(overallCounts, r.status);
      if (r.status !== null) {
        overallLatencies.push(r.durationMs);
      } else if (r.error && errorSamples.length < 5) {
        errorSamples.push(`${r.endpoint}: ${r.error}`);
      }

      let bucket = byEndpoint.get(r.endpoint);
      if (!bucket) {
        bucket = { counts: emptyCounts(), latencies: [] };
        byEndpoint.set(r.endpoint, bucket);
      }
      recordStatus(bucket.counts, r.status);
      if (r.status !== null) {
        bucket.latencies.push(r.durationMs);
      }
    }

    const endpointReport: Record<string, unknown> = {};
    for (const [ep, data] of [...byEndpoint.entries()].sort((a, b) =>
      a[0].localeCompare(b[0]),
    )) {
      endpointReport[ep] = {
        counts: data.counts,
        latencyMs: summarizeLatencies(data.latencies),
      };
    }

    if (dbHandle && (!opts.noCleanup || opts.ephemeral)) {
      cleanupReport = await cleanupTestArtifacts({
        dbClient: dbHandle.client,
        cycleId: activeCycleId,
        rollPrefix,
        ephemeral: opts.ephemeral,
      });
    }

    const report = {
      config: {
        baseUrl: opts.baseUrl,
        cycleId: activeCycleId,
        ephemeral: opts.ephemeral,
        concurrency: opts.concurrency,
        shiftKey: opts.shiftKey,
        uploadPayloadBytes: sampleBytes,
      },
      summary: {
        totalRequests: results.length,
        totalDurationMs: Number(totalDurationMs.toFixed(2)),
        throughputReqPerSec: Number(
          ((results.length / totalDurationMs) * 1000).toFixed(2),
        ),
        latencyMs: summarizeLatencies(overallLatencies),
        statusCounts: overallCounts,
        errorSamples,
      },
      processMemoryMB: {
        before: {
          rss: formatMB(memBefore.rss),
          heapUsed: formatMB(memBefore.heapUsed),
          heapTotal: formatMB(memBefore.heapTotal),
        },
        after: {
          rss: formatMB(memAfter.rss),
          heapUsed: formatMB(memAfter.heapUsed),
          heapTotal: formatMB(memAfter.heapTotal),
        },
      },
      byEndpoint: endpointReport,
      cleanup: cleanupReport,
    };

    console.log(JSON.stringify(report, null, 2));
  } finally {
    if (dbHandle) {
      if (opts.ephemeral && !cleanupReport) {
        await cleanupTestArtifacts({
          dbClient: dbHandle.client,
          cycleId: activeCycleId,
          rollPrefix,
          ephemeral: true,
        }).catch(() => {});
      }
      await dbHandle.client.end({ timeout: 5 });
    }
  }
}

await main();
