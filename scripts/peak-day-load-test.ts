/**
 * Pre-release Peak-Day 2x Burst Load & Security Verification Script.
 *
 * Strictly uses an ephemeral in-process mock SSC server — NEVER hits real SSC portals.
 *
 * Usage:
 *   bun --env-file=.env scripts/peak-day-load-test.ts
 */

import { performance } from "node:perf_hooks";
import {
  binarySearchRank,
  buildCumulativeCurve,
} from "../apps/api/src/analytics/aggregator/curves";
import { HostController } from "../apps/api/src/ingestion/fetch/host-controller";
import { createDb, eq, schema, sql } from "../apps/api/src/lib/infra/db";
import { stripUntrustedHtmlForPreview } from "../packages/shared/src/core/html-sanitize";
import { createMockSscHandler } from "./mock-ssc-server/server";

const API_BASE = process.env.LOAD_TEST_API_BASE ?? "http://localhost:3001";

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(
    sorted.length - 1,
    Math.floor((p / 100) * sorted.length),
  );
  return sorted[idx] ?? 0;
}

async function runBinarySearchBenchmark() {
  const freq = new Map<string, number>();
  let totalCandidates = 0;
  for (let score = 0; score <= 200; score += 0.25) {
    const key = score.toFixed(5);
    const n = 125; // 801 buckets * 125 ≈ 100,125 candidates
    freq.set(key, n);
    totalCandidates += n;
  }
  const curve = buildCumulativeCurve(freq);

  // Warmup
  for (let i = 0; i < 200; i++) {
    binarySearchRank(curve, ((i % 200) + 0.5).toFixed(5));
  }

  const samples: number[] = [];
  for (let i = 0; i < 5_000; i++) {
    const target = ((i * 0.37) % 200).toFixed(5);
    const t0 = performance.now();
    const res = binarySearchRank(curve, target);
    samples.push(performance.now() - t0);
    if (res.total !== totalCandidates || res.rank < 1) {
      throw new Error(
        `Invalid binarySearchRank result: ${JSON.stringify(res)}`,
      );
    }
  }
  samples.sort((a, b) => a - b);
  const p50 = percentile(samples, 50);
  const p95 = percentile(samples, 95);
  const p99 = percentile(samples, 99);
  if (p95 >= 5) {
    throw new Error(`binarySearchRank p95 too slow: ${p95.toFixed(3)}ms`);
  }
  return {
    totalCandidates,
    buckets: curve.scores.length,
    p50Ms: Number(p50.toFixed(4)),
    p95Ms: Number(p95.toFixed(4)),
    p99Ms: Number(p99.toFixed(4)),
  };
}

async function runMockBurstChaosCheck() {
  const mockServer = Bun.serve({
    port: 0,
    fetch: createMockSscHandler({
      chaos: {
        delayMs: 5,
        error503Rate: 0.35,
        busy200Rate: 0.25,
        cutoff200Rate: 0.2,
      },
    }),
  });

  const controller = new HostController({
    initialConcurrency: 5,
    maxConcurrency: 15,
    minWindowSamples: 6,
    failureRateThreshold: 0.5,
    minCooldownMs: 60_000,
    maxCooldownMs: 120_000,
  });

  const host = `127.0.0.1:${mockServer.port}`;
  const url = `http://${host}/SicpoT12026kdsjbfkQchallengeieuhdncbcNov25/ViewCandResponse.aspx?enckey=1NkhnqSVJ4Pzudrwqas`;

  let ok200 = 0;
  let busyOrCutoff200 = 0;
  let status503 = 0;
  let breakerBlocked = 0;

  try {
    // Fire 200 requests (2x burst of 100/s) gated through HostController.
    const burst = Array.from({ length: 200 }, async () => {
      if (!controller.tryAcquire(host)) {
        breakerBlocked += 1;
        return;
      }
      try {
        const res = await fetch(url);
        if (res.status === 503) {
          status503 += 1;
          controller.recordFailure(host);
          return;
        }
        const text = await res.text();
        if (
          text.includes("Server is busy") ||
          !text.toLowerCase().includes("</html>")
        ) {
          busyOrCutoff200 += 1;
          controller.recordFailure(host);
          return;
        }
        ok200 += 1;
        controller.recordSuccess(host);
      } catch {
        controller.recordFailure(host);
      }
    });
    await Promise.all(burst);

    const state = controller.getHostState(host);
    if (breakerBlocked === 0 && state.breakerState === "CLOSED") {
      throw new Error(
        "Expected chaos failure rate to trip breaker or shed burst load",
      );
    }
    return {
      ok200,
      busyOrCutoff200,
      status503,
      breakerBlocked,
      finalBreakerState: state.breakerState,
      finalConcurrency: state.currentConcurrency,
    };
  } finally {
    mockServer.stop(true);
  }
}

async function runHistogramInvariantCheck() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    return { skipped: true, reason: "DATABASE_URL not set" };
  }
  const { db, client } = createDb(databaseUrl, { max: 2 });
  try {
    const cycles = await db
      .select({ id: schema.examCycles.id, name: schema.examCycles.name })
      .from(schema.examCycles)
      .where(eq(schema.examCycles.status, "ACTIVE"));

    const results: Array<{
      examCycleId: string;
      name: string;
      verifiedCleanCount: number;
      histogramSum: number;
      matched: boolean;
    }> = [];

    for (const cycle of cycles) {
      const [subRow] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(schema.submissions)
        .where(
          sql`${schema.submissions.examCycleId} = ${cycle.id}::uuid AND ${schema.submissions.isQuarantined} = false AND ${schema.submissions.isVerified} = true`,
        );
      const [histRow] = await db
        .select({
          total: sql<number>`coalesce(sum(${schema.histograms.count}), 0)::int`,
        })
        .from(schema.histograms)
        .where(
          sql`${schema.histograms.examCycleId} = ${cycle.id}::uuid AND ${schema.histograms.keyVersion} = 1`,
        );
      const verifiedCleanCount = subRow?.count ?? 0;
      const histogramSum = histRow?.total ?? 0;
      results.push({
        examCycleId: cycle.id,
        name: cycle.name,
        verifiedCleanCount,
        histogramSum,
        matched: verifiedCleanCount === histogramSum,
      });
    }

    const mismatched = results.filter((r) => !r.matched);
    if (mismatched.length > 0) {
      throw new Error(
        `Histogram invariant drift detected: ${JSON.stringify(mismatched)}`,
      );
    }
    return { checkedCycles: results.length, results };
  } finally {
    await client.end({ timeout: 5 });
  }
}

async function runSecurityChecks() {
  // 1. Pure HTML script/event sanitization check.
  const dirty =
    '<div onclick="alert(1)">Hello<script>fetch("http://evil")</script><img src=x onerror="evil()"></div>';
  const sanitized = stripUntrustedHtmlForPreview(dirty);
  if (
    /<script/i.test(sanitized) ||
    /\bonclick\s*=/i.test(sanitized) ||
    /\bonerror\s*=/i.test(sanitized)
  ) {
    throw new Error(`Sanitizer leaked executable markup: ${sanitized}`);
  }

  // 2. Live API security header + SSRF + 2MB limit probes (skip cleanly if API unreachable).
  let healthOk = false;
  try {
    const ping = await fetch(`${API_BASE}/health`);
    healthOk = ping.ok;
  } catch {
    return { sanitizedOk: true, apiProbesSkipped: true };
  }
  if (!healthOk) return { sanitizedOk: true, apiProbesSkipped: true };

  const adminRes = await fetch(`${API_BASE}/api/admin/runtime-settings`);
  if (adminRes.status !== 401) {
    throw new Error(
      `Expected 401 unauthenticated /api/admin/runtime-settings, got ${adminRes.status}`,
    );
  }

  const ssrfRes = await fetch(`${API_BASE}/api/submissions/fetch-url`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      examCycleId: "00000000-0000-4000-8000-000000000102",
      url: "http://169.254.169.254/latest/meta-data/",
      verticalCategory: "UR",
      horizontalCategory: "NONE",
      gender: "MALE",
      regionCode: "DL",
      paperLanguage: "EN",
    }),
  });
  if (ssrfRes.status !== 403) {
    throw new Error(`Expected SSRF block 403, got ${ssrfRes.status}`);
  }

  // 3. > 2 MB HTML upload rejected with 413.
  const oversizeBody = new FormData();
  oversizeBody.append(
    "file",
    new File([new Uint8Array(2 * 1024 * 1024 + 512)], "big.html", {
      type: "text/html",
    }),
  );
  const bigRes = await fetch(`${API_BASE}/api/submissions/upload`, {
    method: "POST",
    body: oversizeBody,
  });
  if (bigRes.status !== 413) {
    throw new Error(`Expected >2MB upload 413, got ${bigRes.status}`);
  }

  // 4. Scorecard headers (best-effort lookup of first public cycle scorecard if present).
  const referrerPolicy = adminRes.headers.get("referrer-policy");
  if (referrerPolicy !== "strict-origin") {
    throw new Error(
      `Expected Referrer-Policy: strict-origin, got ${referrerPolicy}`,
    );
  }

  return {
    sanitizedOk: true,
    adminUnauthStatus: adminRes.status,
    ssrfStatus: ssrfRes.status,
    oversizeUploadStatus: bigRes.status,
    referrerPolicy,
  };
}

async function main() {
  const report = {
    binarySearch100k: await runBinarySearchBenchmark(),
    chaosBurst2x: await runMockBurstChaosCheck(),
    histogramInvariant: await runHistogramInvariantCheck(),
    securityProbes: await runSecurityChecks(),
  };
  console.log(JSON.stringify(report, null, 2));
}

void main().catch((err) => {
  console.error("PEAK-DAY LOAD TEST FAILED:", err);
  process.exit(1);
});
