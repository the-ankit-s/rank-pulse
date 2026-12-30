/**
 * Pre-release SSC chaos test script.
 * Spins up the mock SSC server in-process with slow delays, HTTP 503s,
 * disguised HTTP 200 "Server Busy" pages, and truncated/cut-off HTTP 200 sheets,
 * then asserts our completeness gate + AIMD controller + circuit breaker reject
 * every single bad response and accept only intact sheets.
 *
 * Run: bun scripts/test-ssc-chaos.ts
 */
import { inspectRawHtmlIntegrity } from "../apps/api/src/ingestion/fetch/completeness";
import { HostController } from "../apps/api/src/ingestion/fetch/host-controller";
import { createMockSscHandler } from "./mock-ssc-server/server";

const handler = createMockSscHandler({
  port: 0,
  chaos: { delayMs: 0, error503Rate: 0, busy200Rate: 0, cutoff200Rate: 0 },
});
const server = Bun.serve({ port: 0, fetch: handler });
const base = `http://localhost:${server.port}`;
const sheetUrl = `${base}/SicpoT12026kdsjbfkQchallengeieuhdncbcNov25/ViewCandResponse.aspx?enckey=CHAOS123`;

async function setChaos(patch: Record<string, unknown>) {
  await fetch(`${base}/__chaos`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patch),
  });
}

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(`CHAOS TEST FAILED: ${msg}`);
}

try {
  // 1. Disguised HTTP 200 "Server Busy" page -> must be rejected!
  await setChaos({
    delayMs: 0,
    error503Rate: 0,
    busy200Rate: 1,
    cutoff200Rate: 0,
    resetHits: true,
  });
  const busyRes = await fetch(sheetUrl);
  assert(busyRes.status === 200, "expected mock busy page to return HTTP 200");
  const busyCheck = inspectRawHtmlIntegrity(await busyRes.text());
  assert(
    !busyCheck.complete && busyCheck.code === "SERVER_BUSY_PAGE",
    "busy 200 was NOT rejected!",
  );
  console.log("[PASS] Disguised HTTP 200 'Server Busy' page rejected");

  // 2. Truncated / cut-off HTTP 200 page -> must be rejected!
  await setChaos({
    delayMs: 0,
    error503Rate: 0,
    busy200Rate: 0,
    cutoff200Rate: 1,
  });
  const cutRes = await fetch(sheetUrl);
  assert(
    cutRes.status === 200,
    "expected mock cut-off page to return HTTP 200",
  );
  const cutCheck = inspectRawHtmlIntegrity(await cutRes.text());
  assert(
    !cutCheck.complete && cutCheck.code === "TRUNCATED_HTML",
    "cut-off 200 was NOT rejected!",
  );
  console.log("[PASS] Truncated / cut-off HTTP 200 page rejected");

  // 3. HTTP 503 burst -> AIMD halves concurrency & breaker trips OPEN!
  await setChaos({
    delayMs: 0,
    error503Rate: 1,
    busy200Rate: 0,
    cutoff200Rate: 0,
  });
  const ctrl = new HostController({
    initialConcurrency: 5,
    minWindowSamples: 6,
    failureRateThreshold: 0.5,
    minCooldownMs: 60_000,
    maxCooldownMs: 120_000,
  });
  for (let i = 0; i < 6; i++) {
    const acquired = ctrl.tryAcquire(`localhost:${server.port}`);
    if (!acquired) break;
    const r = await fetch(sheetUrl);
    if (r.status >= 500) ctrl.recordFailure(`localhost:${server.port}`);
    else ctrl.recordSuccess(`localhost:${server.port}`);
  }
  const snap = ctrl.getHostState(`localhost:${server.port}`);
  assert(
    snap.breakerState === "OPEN",
    "circuit breaker did NOT trip OPEN on 503 burst",
  );
  assert(
    snap.currentConcurrency === 1,
    `expected halved concurrency floor 1, got ${snap.currentConcurrency}`,
  );
  console.log(
    "[PASS] HTTP 503 burst halved concurrency and tripped circuit breaker OPEN",
  );

  // 4. Slow server delay check
  await setChaos({
    delayMs: 400,
    error503Rate: 0,
    busy200Rate: 0,
    cutoff200Rate: 0,
  });
  const t0 = performance.now();
  const slowRes = await fetch(sheetUrl);
  const elapsed = Math.round(performance.now() - t0);
  assert(
    slowRes.status === 200 && elapsed >= 350,
    "expected delayed 200 response",
  );
  const goodCheck = inspectRawHtmlIntegrity(await slowRes.text());
  assert(goodCheck.complete, "valid delayed sheet was unexpectedly rejected!");
  console.log(`[PASS] Delayed valid response accepted (${elapsed} ms)`);
} finally {
  server.stop(true);
}

console.log("\nAll SSC chaos checks passed.");
