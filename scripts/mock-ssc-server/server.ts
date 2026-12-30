import { existsSync, readFileSync } from "node:fs";
import { basename, extname, isAbsolute, relative, resolve } from "node:path";
import { classifyDiscoveredExam } from "../../apps/api/src/discovery/answer-keys/classifier";
import {
  fetchManualDiscoveryUrl,
  fetchSarkariAnswerKeys,
  looksLikeAntiBotBlock,
  parseTelegramChannelPreviewHtml,
} from "../../apps/api/src/discovery/sources/sources";
import {
  runCpo2025VerificationSuite,
  type VerificationReport,
} from "./analytics-verifier";
import {
  getCpo2025LabStatus,
  resetCpo2025Lab,
  seedCpo2025Cohort,
  switchLabPrimaryFormula,
} from "./cpo-2025-seeder";
import {
  getCpo2026BenchStatus,
  resetCpo2026Bench,
  runCpo2026RankMitraBenchmark,
  seedCpo2026BenchCohort,
} from "./cpo-2026-real-lab";
import { renderMockDashboardHtml } from "./dashboard";
import {
  type MockDiscoveryMode,
  renderMockManualResponse,
  renderMockSarkariDetailHtml,
  renderMockSarkariListingHtml,
  renderMockTelegramPreviewHtml,
} from "./discovery-fixtures";
import {
  findPairedEnckeysSameShift,
  generateRandomEncKey,
  generateSheetPayload,
  type KeyScenarioMode,
  normalizeEncKey,
  type QuestionOverride,
  SSC_PART_META,
  type SscPartNumber,
} from "./generator";
import {
  DEFAULT_TEMPLATE_DIR,
  listLoadedTemplates,
  OFFICIAL_BASE_PATH,
  renderPatchedSscHtml,
} from "./template-patcher";

const CONTENT_TYPES: Record<string, string> = {
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
};

/**
 * Sleeps for `delayMs` unless `signal` aborts first (clears the timer immediately).
 * Returns `true` if aborted, `false` if full delay elapsed.
 */
export function sleepWithAbort(
  delayMs: number,
  signal?: AbortSignal,
): Promise<boolean> {
  if (delayMs <= 0) return Promise.resolve(false);
  if (signal?.aborted) return Promise.resolve(true);

  return new Promise<boolean>((resolve) => {
    const onAbort = () => {
      clearTimeout(timer);
      resolve(true);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve(false);
    }, delayMs);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function parsePartFromPathname(pathname: string): SscPartNumber | null {
  const lower = pathname.toLowerCase();
  if (lower.endsWith("/viewcandresponse.aspx")) return 1;
  if (lower.endsWith("/viewcandresponse2.aspx")) return 2;
  if (lower.endsWith("/viewcandresponse3.aspx")) return 3;
  if (lower.endsWith("/viewcandresponse4.aspx")) return 4;
  return null;
}

function getEncKeyParam(searchParams: URLSearchParams): string | null {
  for (const [k, v] of searchParams.entries()) {
    if (k.toLowerCase() === "enckey") return v;
  }
  return null;
}

export interface MockChaosConfig {
  delayMs: number;
  error503Rate: number;
  error429Rate: number;
  busy200Rate: number;
  cutoff200Rate: number;
  wrongBoard200Rate: number;
}

export interface MockScenarioConfig {
  keyMode: KeyScenarioMode;
  overrides: QuestionOverride[];
  tamperChosen: boolean;
  xssInject: boolean;
  dropPartLinks: boolean;
  /** Optional list of SSC part numbers (1..4) that deterministically return HTTP 503 for progressive fetch testing. */
  failParts: SscPartNumber[];
}

export interface MockRequestLogEntry {
  ts: string;
  status: number;
  outcome:
    | "OK"
    | "JSON"
    | "503"
    | "429"
    | "BUSY"
    | "CUTOFF"
    | "ABORTED"
    | "WRONG_BOARD"
    | "TAMPER"
    | "XSS"
    | "SSRF_TRAP"
    | "OVERSIZE";
  keyMode: KeyScenarioMode;
  enckey: string;
  part: SscPartNumber | null;
  url: string;
  latencyMs: number;
}

const VALID_KEY_MODES = new Set<KeyScenarioMode>([
  "TENTATIVE",
  "FINAL_CLEAN",
  "CONFLICT",
  "MASS_FLIP",
  "CUSTOM",
]);

const VALID_VERTICAL = new Set(["UR", "OBC", "EWS", "SC", "ST"]);
const VALID_HORIZONTAL = new Set([
  "NONE",
  "EX_SM",
  "OH",
  "VH",
  "HH",
  "OTHER_PWD",
]);
const VALID_GENDER = new Set(["MALE", "FEMALE", "NONE"]);
const VALID_REGION_CODE = /^[A-Z0-9_]{2,12}$/;
const VALID_LANG_CODE = /^[A-Z]{2,3}$/;

function applyPreset(
  preset: string,
  chaos: MockChaosConfig,
  scenario: MockScenarioConfig,
) {
  // Always reset faults cleanly before applying preset
  chaos.delayMs = 0;
  chaos.error503Rate = 0;
  chaos.error429Rate = 0;
  chaos.busy200Rate = 0;
  chaos.cutoff200Rate = 0;
  chaos.wrongBoard200Rate = 0;
  scenario.keyMode = "TENTATIVE";
  scenario.tamperChosen = false;
  scenario.xssInject = false;
  scenario.dropPartLinks = false;
  scenario.failParts = [];

  switch (preset) {
    case "final_clean":
      scenario.keyMode = "FINAL_CLEAN";
      break;
    case "conflict":
      scenario.keyMode = "CONFLICT";
      break;
    case "mass_flip":
      scenario.keyMode = "MASS_FLIP";
      break;
    case "slow":
      chaos.delayMs = 3_000;
      break;
    case "outage":
      chaos.error503Rate = 0.5;
      break;
    case "rate_limit":
      chaos.error429Rate = 0.5;
      break;
    case "busy_cutoff":
      chaos.busy200Rate = 0.4;
      chaos.cutoff200Rate = 0.4;
      break;
    case "wrong_board":
      chaos.wrongBoard200Rate = 1;
      break;
    case "tamper":
      scenario.tamperChosen = true;
      break;
    case "xss":
      scenario.xssInject = true;
      break;
    default:
      break;
  }
}

function isAllowedLoopbackTarget(raw: string): URL | null {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:")
      return null;
    if (parsed.hostname !== "localhost" && parsed.hostname !== "127.0.0.1") {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function createMockSscHandler(options?: {
  templateDir?: string;
  port?: number;
  chaos?: Partial<MockChaosConfig>;
  scenario?: Partial<MockScenarioConfig>;
}) {
  const templateDir =
    options?.templateDir ??
    process.env.SSC_TEMPLATE_DIR ??
    DEFAULT_TEMPLATE_DIR;
  const port = options?.port ?? Number(process.env.MOCK_SSC_PORT ?? 4010);

  const chaos: MockChaosConfig = {
    delayMs: options?.chaos?.delayMs ?? Number(process.env.MOCK_DELAY_MS ?? 0),
    error503Rate:
      options?.chaos?.error503Rate ?? Number(process.env.MOCK_503_RATE ?? 0),
    error429Rate:
      options?.chaos?.error429Rate ?? Number(process.env.MOCK_429_RATE ?? 0),
    busy200Rate:
      options?.chaos?.busy200Rate ?? Number(process.env.MOCK_BUSY_RATE ?? 0),
    cutoff200Rate:
      options?.chaos?.cutoff200Rate ??
      Number(process.env.MOCK_CUTOFF_RATE ?? 0),
    wrongBoard200Rate:
      options?.chaos?.wrongBoard200Rate ??
      Number(process.env.MOCK_WRONG_BOARD_RATE ?? 0),
  };

  const scenario: MockScenarioConfig = {
    keyMode: options?.scenario?.keyMode ?? "TENTATIVE",
    overrides: options?.scenario?.overrides ?? [],
    tamperChosen: options?.scenario?.tamperChosen ?? false,
    xssInject: options?.scenario?.xssInject ?? false,
    dropPartLinks: options?.scenario?.dropPartLinks ?? false,
    failParts: options?.scenario?.failParts ?? [],
  };

  let totalHits = 0;
  const hitsByUrl = new Map<string, number>();
  const requestLogs: MockRequestLogEntry[] = [];
  const discoveryDetailHits: Array<{ slug: string; ts: number }> = [];
  let lastVerificationReport: VerificationReport | null = null;

  const pushLog = (entry: MockRequestLogEntry) => {
    requestLogs.unshift(entry);
    if (requestLogs.length > 100) requestLogs.length = 100;
  };

  return async (req: Request): Promise<Response> => {
    const url = new URL(req.url);
    const { pathname, searchParams } = url;

    if (pathname === "/favicon.ico") {
      const svg =
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#0f172a"/><circle cx="16" cy="16" r="8" fill="#10b981"/></svg>';
      return new Response(svg, {
        status: 200,
        headers: {
          "content-type": "image/svg+xml",
          "cache-control": "public, max-age=86400",
        },
      });
    }

    // Backwards-compatible /__chaos endpoint (used by scripts/test-ssc-chaos.ts & peak-day-load-test.ts)
    if (pathname === "/__chaos") {
      if (req.method === "POST") {
        const body = (await req.json().catch(() => ({}))) as Partial<
          MockChaosConfig & { resetHits?: boolean }
        >;
        if (typeof body.delayMs === "number") {
          chaos.delayMs = Math.max(0, Math.min(60_000, body.delayMs));
        }
        if (typeof body.error503Rate === "number") {
          chaos.error503Rate = Math.min(1, Math.max(0, body.error503Rate));
        }
        if (typeof body.error429Rate === "number") {
          chaos.error429Rate = Math.min(1, Math.max(0, body.error429Rate));
        }
        if (typeof body.busy200Rate === "number") {
          chaos.busy200Rate = Math.min(1, Math.max(0, body.busy200Rate));
        }
        if (typeof body.cutoff200Rate === "number") {
          chaos.cutoff200Rate = Math.min(1, Math.max(0, body.cutoff200Rate));
        }
        if (typeof body.wrongBoard200Rate === "number") {
          chaos.wrongBoard200Rate = Math.min(
            1,
            Math.max(0, body.wrongBoard200Rate),
          );
        }
        if (body.resetHits) {
          totalHits = 0;
          hitsByUrl.clear();
          requestLogs.length = 0;
        }
      }
      return Response.json({
        chaos,
        scenario,
        totalHits,
        hitsByUrl: Object.fromEntries(hitsByUrl.entries()),
      });
    }

    // Unified dashboard control endpoint
    if (pathname === "/__control") {
      if (req.method === "POST") {
        const body = (await req.json().catch(() => ({}))) as {
          preset?: string;
          chaos?: Partial<MockChaosConfig>;
          scenario?: Partial<MockScenarioConfig>;
          resetHits?: boolean;
        };
        if (body.preset) applyPreset(body.preset, chaos, scenario);
        if (body.chaos) {
          if (typeof body.chaos.delayMs === "number") {
            chaos.delayMs = Math.max(0, Math.min(60_000, body.chaos.delayMs));
          }
          if (typeof body.chaos.error503Rate === "number") {
            chaos.error503Rate = Math.min(
              1,
              Math.max(0, body.chaos.error503Rate),
            );
          }
          if (typeof body.chaos.error429Rate === "number") {
            chaos.error429Rate = Math.min(
              1,
              Math.max(0, body.chaos.error429Rate),
            );
          }
          if (typeof body.chaos.busy200Rate === "number") {
            chaos.busy200Rate = Math.min(
              1,
              Math.max(0, body.chaos.busy200Rate),
            );
          }
          if (typeof body.chaos.cutoff200Rate === "number") {
            chaos.cutoff200Rate = Math.min(
              1,
              Math.max(0, body.chaos.cutoff200Rate),
            );
          }
          if (typeof body.chaos.wrongBoard200Rate === "number") {
            chaos.wrongBoard200Rate = Math.min(
              1,
              Math.max(0, body.chaos.wrongBoard200Rate),
            );
          }
        }
        if (body.scenario) {
          if (
            body.scenario.keyMode &&
            VALID_KEY_MODES.has(body.scenario.keyMode)
          ) {
            scenario.keyMode = body.scenario.keyMode;
          }
          if (Array.isArray(body.scenario.overrides)) {
            scenario.overrides = body.scenario.overrides.filter(
              (o) =>
                o &&
                Number.isInteger(o.questionNo) &&
                o.questionNo >= 1 &&
                o.questionNo <= 100 &&
                (o.transition === "RIGHT" ||
                  o.transition === "BONUS" ||
                  o.transition === "DROPPED"),
            );
          }
          if (typeof body.scenario.tamperChosen === "boolean") {
            scenario.tamperChosen = body.scenario.tamperChosen;
          }
          if (typeof body.scenario.xssInject === "boolean") {
            scenario.xssInject = body.scenario.xssInject;
          }
          if (typeof body.scenario.dropPartLinks === "boolean") {
            scenario.dropPartLinks = body.scenario.dropPartLinks;
          }
          if (Array.isArray(body.scenario.failParts)) {
            scenario.failParts = [
              ...new Set(
                body.scenario.failParts
                  .map((p) => Number(p))
                  .filter(
                    (p): p is SscPartNumber =>
                      p === 1 || p === 2 || p === 3 || p === 4,
                  ),
              ),
            ];
          }
        }
        if (body.resetHits) {
          totalHits = 0;
          hitsByUrl.clear();
          requestLogs.length = 0;
        }
      }
      return Response.json({
        chaos,
        scenario,
        totalHits,
        hitsByUrl: Object.fromEntries(hitsByUrl.entries()),
      });
    }

    if (pathname === "/__logs") {
      const outcomeCounts: Record<string, number> = {};
      for (const l of requestLogs) {
        outcomeCounts[l.outcome] = (outcomeCounts[l.outcome] ?? 0) + 1;
      }
      return Response.json({ logs: requestLogs, outcomeCounts });
    }

    // Side-by-side Tentative vs Active key diff for any enckey (all 100 questions across 4 parts)
    if (pathname === "/__key-diff") {
      const enckey = normalizeEncKey(getEncKeyParam(searchParams));
      const baseParts = ([1, 2, 3, 4] as const).map((p) =>
        generateSheetPayload(enckey, p, { keyMode: "TENTATIVE" }),
      );
      const currParts = ([1, 2, 3, 4] as const).map((p) =>
        generateSheetPayload(enckey, p, {
          keyMode: scenario.keyMode,
          overrides: scenario.overrides,
          tamperChosen: scenario.tamperChosen,
        }),
      );

      const diffs: Array<{
        questionNo: number;
        partLabel: string;
        oldOfficial: number;
        newOfficial: number;
        chosenOption: number | null;
        oldStatus: string;
        newStatus: string;
        transition: string;
        tampered: boolean;
      }> = [];

      for (let pi = 0; pi < 4; pi++) {
        const bp = baseParts[pi];
        const cp = currParts[pi];
        if (!bp || !cp) continue;
        for (let qi = 0; qi < bp.part.questions.length; qi++) {
          const bq = bp.part.questions[qi];
          const cq = cp.part.questions[qi];
          if (!bq || !cq) continue;
          const tampered = bq.chosenOption !== cq.chosenOption;
          const changed =
            bq.officialOption !== cq.officialOption ||
            bq.status !== cq.status ||
            tampered;
          if (changed) {
            diffs.push({
              questionNo: bq.questionNo,
              partLabel: bp.part.label,
              oldOfficial: bq.officialOption,
              newOfficial: cq.officialOption,
              chosenOption: cq.chosenOption,
              oldStatus: bq.status,
              newStatus: cq.status,
              transition: cq.transition ?? "RIGHT",
              tampered,
            });
          }
        }
      }

      const baseScore = Number(baseParts[0]?.overall.rawScore ?? 0);
      const currScore = Number(currParts[0]?.overall.rawScore ?? 0);
      const currOverall = currParts[0]?.overall;
      const attempted = (currOverall?.right ?? 0) + (currOverall?.wrong ?? 0);
      const accuracyPct =
        attempted > 0
          ? Number((((currOverall?.right ?? 0) / attempted) * 100).toFixed(2))
          : 0;
      return Response.json({
        enckey,
        profile: baseParts[0]?.profile,
        keyMode: scenario.keyMode,
        tamperChosen: scenario.tamperChosen,
        tentativeScore: baseParts[0]?.overall.rawScore,
        currentScore: currParts[0]?.overall.rawScore,
        scoreDelta: (currScore - baseScore).toFixed(5),
        overall: {
          right: currOverall?.right ?? 0,
          wrong: currOverall?.wrong ?? 0,
          unattempted: currOverall?.unattempted ?? 0,
          bonus: currOverall?.bonus ?? 0,
          dropped: currOverall?.dropped ?? 0,
          totalQuestions: currOverall?.totalQuestions ?? 100,
          accuracyPct,
        },
        partSummaries: currParts.map((cp, pi) => {
          const bp = baseParts[pi];
          return {
            part: cp.part.part,
            label: cp.part.label,
            subjectName: cp.part.subjectName,
            rawScore: cp.part.rawScore,
            right: cp.part.right,
            wrong: cp.part.wrong,
            unattempted: cp.part.unattempted,
            bonus: cp.part.bonus,
            dropped: cp.part.dropped,
            questions: cp.part.questions.map((q, qi) => ({
              questionNo: q.questionNo,
              status: q.status,
              tentativeOfficialOption:
                bp?.part.questions[qi]?.officialOption ?? q.officialOption,
              officialOption: q.officialOption,
              chosenOption: q.chosenOption,
              transition: q.transition ?? "RIGHT",
              changed:
                Boolean(q.changedFromTentative) ||
                bp?.part.questions[qi]?.chosenOption !== q.chosenOption,
            })),
          };
        }),
        diffs,
      });
    }

    // Optional loopback-only proxy to list Rank Mitra exam cycles (avoids browser CORS issues)
    if (pathname === "/__rm-cycles") {
      const apiBase = isAllowedLoopbackTarget(
        searchParams.get("apiBase") ?? "http://localhost:3001",
      );
      if (!apiBase) {
        return Response.json(
          { error: "Only localhost/127.0.0.1 API URLs are permitted." },
          400,
        );
      }
      try {
        const res = await fetch(`${apiBase.origin}/api/public/exam-cycles`);
        if (!res.ok) {
          return Response.json(
            { error: `Rank Mitra API returned HTTP ${res.status}` },
            502,
          );
        }
        return Response.json(await res.json());
      } catch (err) {
        return Response.json(
          {
            error:
              err instanceof Error
                ? err.message
                : "Could not reach Rank Mitra API",
          },
          502,
        );
      }
    }

    // Optional loopback-only helper to submit a mock candidate URL straight into Rank Mitra
    if (pathname === "/__send-to-rankmitra" && req.method === "POST") {
      const body = (await req.json().catch(() => ({}))) as {
        apiBase?: string;
        examCycleId?: string;
        enckey?: string;
        verticalCategory?: string;
        horizontalCategory?: string;
        gender?: string;
        regionCode?: string;
        paperLanguage?: string;
      };
      const apiBase = isAllowedLoopbackTarget(
        body.apiBase ?? "http://localhost:3001",
      );
      if (!apiBase || !body.examCycleId || !body.enckey) {
        return Response.json(
          { error: "Provide valid localhost apiBase, examCycleId, and enckey" },
          400,
        );
      }
      const verticalCategory =
        body.verticalCategory && VALID_VERTICAL.has(body.verticalCategory)
          ? body.verticalCategory
          : "UR";
      const horizontalCategory =
        body.horizontalCategory && VALID_HORIZONTAL.has(body.horizontalCategory)
          ? body.horizontalCategory
          : "NONE";
      const gender =
        body.gender && VALID_GENDER.has(body.gender) ? body.gender : "MALE";
      const regionCode =
        body.regionCode && VALID_REGION_CODE.test(body.regionCode)
          ? body.regionCode
          : "DL";
      const paperLanguage =
        body.paperLanguage && VALID_LANG_CODE.test(body.paperLanguage)
          ? body.paperLanguage
          : "EN";

      const sheetUrl = `${url.origin}${OFFICIAL_BASE_PATH}/ViewCandResponse.aspx?enckey=${encodeURIComponent(body.enckey)}`;
      try {
        const res = await fetch(`${apiBase.origin}/api/submissions/fetch-url`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            examCycleId: body.examCycleId,
            url: sheetUrl,
            verticalCategory,
            horizontalCategory,
            gender,
            regionCode,
            paperLanguage,
          }),
        });
        const data = await res.json().catch(() => ({}));
        return Response.json(
          {
            status: res.status,
            sheetUrl,
            enckey: body.enckey,
            tags: {
              verticalCategory,
              horizontalCategory,
              gender,
              regionCode,
              paperLanguage,
            },
            response: data,
          },
          { status: 200 },
        );
      } catch (err) {
        return Response.json(
          {
            status: 0,
            sheetUrl,
            enckey: body.enckey,
            error: err instanceof Error ? err.message : "Request failed",
          },
          { status: 502 },
        );
      }
    }

    // Fire a controlled burst against this mock server itself (for breaker & log stress testing)
    if (pathname === "/__burst" && req.method === "POST") {
      const body = (await req.json().catch(() => ({}))) as { count?: number };
      const count = Math.max(1, Math.min(50, Math.floor(body.count ?? 10)));
      const started = Date.now();
      const summary: Record<string, number> = {};
      await Promise.all(
        Array.from({ length: count }, async (_, i) => {
          const target = `${url.origin}${OFFICIAL_BASE_PATH}/ViewCandResponse.aspx?enckey=burst_${Date.now().toString(36)}_${i}`;
          try {
            const res = await fetch(target);
            const label = String(res.status);
            summary[label] = (summary[label] ?? 0) + 1;
            await res.arrayBuffer();
          } catch {
            summary.ERR = (summary.ERR ?? 0) + 1;
          }
        }),
      );
      return Response.json({
        count,
        durationMs: Date.now() - started,
        statuses: summary,
      });
    }

    if (pathname === "/__sample-pair") {
      const seed = searchParams.get("seed") ?? "demo-shift";
      const pair = findPairedEnckeysSameShift(seed);
      return Response.json({ pair });
    }

    // Security probe endpoints
    if (pathname === "/__redirect-ssrf") {
      pushLog({
        ts: new Date().toISOString(),
        status: 302,
        outcome: "SSRF_TRAP",
        keyMode: scenario.keyMode,
        enckey: "ssrf-probe",
        part: null,
        url: req.url,
        latencyMs: 0,
      });
      return Response.redirect("http://169.254.169.254/latest/meta-data/", 302);
    }

    if (pathname === "/__oversize") {
      pushLog({
        ts: new Date().toISOString(),
        status: 200,
        outcome: "OVERSIZE",
        keyMode: scenario.keyMode,
        enckey: "oversize-probe",
        part: null,
        url: req.url,
        latencyMs: 0,
      });
      const pad = "<!-- padding -->".repeat(165_000); // ~2.6 MB
      return new Response(`<!doctype html><html><body>${pad}</body></html>`, {
        headers: { "Content-Type": "text/html; charset=utf-8" },
      });
    }

    // --- Automated Exam Discovery Mock Endpoints & Test Runner ---
    if (
      pathname === "/__discovery/sarkari/answerkey/" ||
      pathname === "/__discovery/sarkari/answerkey"
    ) {
      const modeParam = (searchParams.get("mode") ??
        "normal") as MockDiscoveryMode;
      const mode: MockDiscoveryMode =
        modeParam === "blocked" ||
        modeParam === "ratelimit" ||
        modeParam === "captcha"
          ? modeParam
          : "normal";
      const res = renderMockSarkariListingHtml(url.origin, mode);
      return new Response(res.html, {
        status: res.status,
        headers: { "Content-Type": "text/html; charset=utf-8" },
      });
    }

    const detailMatch = /^\/__discovery\/sarkari\/detail\/([a-z0-9-]+)$/.exec(
      pathname,
    );
    if (detailMatch?.[1]) {
      discoveryDetailHits.push({ slug: detailMatch[1], ts: Date.now() });
      return new Response(renderMockSarkariDetailHtml(detailMatch[1]), {
        status: 200,
        headers: { "Content-Type": "text/html; charset=utf-8" },
      });
    }

    const tgMatch = /^\/__discovery\/telegram\/s\/([A-Za-z0-9_]{3,64})$/.exec(
      pathname,
    );
    if (tgMatch?.[1]) {
      const modeParam = (searchParams.get("mode") ??
        "normal") as MockDiscoveryMode;
      const mode: MockDiscoveryMode =
        modeParam === "blocked" ||
        modeParam === "ratelimit" ||
        modeParam === "captcha"
          ? modeParam
          : "normal";
      const res = renderMockTelegramPreviewHtml(tgMatch[1], mode);
      return new Response(res.html, {
        status: res.status,
        headers: { "Content-Type": "text/html; charset=utf-8" },
      });
    }

    const manualMatch = /^\/__discovery\/manual\/([a-z0-9-]+)$/.exec(pathname);
    if (manualMatch?.[1]) {
      const res = renderMockManualResponse(manualMatch[1]);
      return new Response(res.html, {
        status: res.status,
        headers: { "Content-Type": "text/html; charset=utf-8" },
      });
    }

    if (pathname === "/__discovery/run-tests" && req.method === "POST") {
      const body = (await req.json().catch(() => ({}))) as {
        target?: "all" | "sarkari_web" | "telegram_web" | "manual_import";
        mode?: MockDiscoveryMode;
        manualUrl?: string;
        titleOverride?: string;
      };
      const target = body.target ?? "all";
      const mode: MockDiscoveryMode =
        body.mode === "blocked" ||
        body.mode === "ratelimit" ||
        body.mode === "captcha"
          ? body.mode
          : "normal";

      type Check = { name: string; pass: boolean; detail: string };
      type SuiteResult = {
        key: "sarkari_web" | "telegram_web" | "manual_import";
        title: string;
        status: "PASS" | "FAIL";
        durationMs: number;
        payloadBytes?: number;
        checks: Check[];
        samples: Array<{
          rawTitle: string;
          cleanName: string;
          board: string;
          parser: string | null;
          hosts: string[];
          sourceUrl: string;
        }>;
      };

      const suites: SuiteResult[] = [];

      if (target === "all" || target === "sarkari_web") {
        const started = Date.now();
        const hitStart = discoveryDetailHits.length;
        const listUrl = `${url.origin}/__discovery/sarkari/answerkey/?mode=${mode}`;
        const rawListRes = await fetch(listUrl);
        const listBytes = (await rawListRes.text()).length;
        const res = await fetchSarkariAnswerKeys(listUrl, {
          maxDetailFetches: 5,
        });
        const hits = discoveryDetailHits.slice(hitStart);
        const gaps: number[] = [];
        for (let i = 1; i < hits.length; i++) {
          const curr = hits[i];
          const prev = hits[i - 1];
          if (curr && prev) gaps.push(curr.ts - prev.ts);
        }
        const minGap = gaps.length > 0 ? Math.min(...gaps) : 0;

        if (mode === "normal") {
          const items = res.kind === "OK" ? res.items : [];
          const classified = items.slice(0, 6).map((item) => ({
            item,
            cls: classifyDiscoveredExam({
              rawTitle: item.rawTitle,
              links: item.links,
              existingCycles: [],
            }),
          }));
          const hostSet = new Set(
            classified.slice(0, 5).flatMap((x) => x.cls.detectedHosts),
          );
          const hasDecoy = items.some((i) =>
            /About Sarkari|Admit Card|Final Result|Syllabus|Contact Us|Privacy Policy/i.test(
              i.rawTitle,
            ),
          );
          const hasAggregatorHost = [...hostSet].some((h) =>
            /sarkariresult|t\.me|youtube|bit\.ly/i.test(h),
          );
          const checks: Check[] = [
            {
              name: "Full HTML payload (~248 KB)",
              pass: listBytes >= 240_000 && listBytes <= 260_000,
              detail: `${(listBytes / 1024).toFixed(1)} KB fetched`,
            },
            {
              name: "Matches answer key / response sheet / question paper (capped at 40)",
              pass: res.kind === "OK" && items.length === 40 && !hasDecoy,
              detail: `Returned ${items.length}/40 items (decoys excluded: ${!hasDecoy})`,
            },
            {
              name: "Fetches exactly first 5 detail pages",
              pass: hits.length === 5,
              detail: `${hits.length} detail hits (${hits.map((h) => h.slug.split("-")[0]).join(", ")})`,
            },
            {
              name: "Polite ~1.2s delay between detail pages",
              pass: gaps.length === 4 && minGap >= 1_050,
              detail: gaps.length
                ? `gaps: [${gaps.map((g) => `${g}ms`).join(", ")}]`
                : "no gaps recorded",
            },
            {
              name: "Extracts official hosts & strips aggregators",
              pass:
                hostSet.has("ssc.gov.in") &&
                hostSet.has("sscexams.cbexams.com") &&
                hostSet.has("rrb.digialm.com") &&
                !hasAggregatorHost,
              detail: `hosts: ${[...hostSet].join(", ") || "none"}`,
            },
          ];
          suites.push({
            key: "sarkari_web",
            title: "Sarkari Result Web (sarkari_web)",
            status: checks.every((c) => c.pass) ? "PASS" : "FAIL",
            durationMs: Date.now() - started,
            payloadBytes: listBytes,
            checks,
            samples: classified.map(({ item, cls }) => ({
              rawTitle: item.rawTitle,
              cleanName: cls.suggestedPayload.name,
              board: cls.suggestedPayload.examBody,
              parser: cls.suggestedPayload.suggestedParserKey,
              hosts: cls.detectedHosts,
              sourceUrl: item.sourceUrl,
            })),
          });
        } else {
          const checks: Check[] = [
            {
              name: `Detects ${mode.toUpperCase()} without bypassing`,
              pass: res.kind === "BLOCKED",
              detail:
                res.kind === "BLOCKED"
                  ? `Stopped politely: ${res.reason}`
                  : `Unexpected result: ${res.kind}`,
            },
            {
              name: "Skips all detail-page fetches when blocked",
              pass: hits.length === 0,
              detail: `${hits.length} detail hits`,
            },
          ];
          suites.push({
            key: "sarkari_web",
            title: `Sarkari Result Web (${mode.toUpperCase()} mode)`,
            status: checks.every((c) => c.pass) ? "PASS" : "FAIL",
            durationMs: Date.now() - started,
            payloadBytes: listBytes,
            checks,
            samples: [],
          });
        }
      }

      if (target === "all" || target === "telegram_web") {
        const started = Date.now();
        const tgUrl = `${url.origin}/__discovery/telegram/s/SarkariResult2012?mode=${mode}`;
        const rawRes = await fetch(tgUrl);
        const html = await rawRes.text();
        const blockReason = looksLikeAntiBotBlock(rawRes.status, html);
        const items = blockReason
          ? []
          : parseTelegramChannelPreviewHtml(html, "SarkariResult2012");

        if (mode === "normal") {
          const hasRawEntity = items.some((i) =>
            /&amp;|&quot;|&#39;|&lt;|&gt;/.test(i.rawTitle),
          );
          const hasDecodedAmp = items.some((i) => i.rawTitle.includes("&"));
          const hasDecoy = items.some((i) =>
            /Admit Card|Final Result|Vacancy Notification|Exam Date/i.test(
              i.rawTitle,
            ),
          );
          const classified = items.slice(0, 5).map((item) => ({
            item,
            cls: classifyDiscoveredExam({
              rawTitle: item.rawTitle,
              links: item.links,
              existingCycles: [],
            }),
          }));
          const hostSet = new Set(
            classified.flatMap((x) => x.cls.detectedHosts),
          );
          const hasAgg = [...hostSet].some((h) =>
            /t\.me|youtube|bit\.ly|sarkariresult/i.test(h),
          );
          const checks: Check[] = [
            {
              name: "Preview HTML payload (~144 KB)",
              pass: html.length >= 138_000 && html.length <= 155_000,
              detail: `${(html.length / 1024).toFixed(1)} KB fetched`,
            },
            {
              name: "Reads answer key / response sheet posts (capped at 30)",
              pass: !blockReason && items.length === 30 && !hasDecoy,
              detail: `Returned ${items.length}/30 posts (decoys excluded: ${!hasDecoy})`,
            },
            {
              name: "Decodes HTML entities (&amp; → &)",
              pass: hasDecodedAmp && !hasRawEntity,
              detail: `raw entities remaining: ${hasRawEntity ? "YES" : "NO"} · sample: "${items[0]?.rawTitle.slice(0, 68) ?? ""}"`,
            },
            {
              name: "Extracts official hosts & strips aggregators",
              pass:
                hostSet.has("ssc.gov.in") &&
                hostSet.has("sscexams.cbexams.com") &&
                hostSet.has("rrb.digialm.com") &&
                !hasAgg,
              detail: `hosts: ${[...hostSet].join(", ") || "none"}`,
            },
          ];
          suites.push({
            key: "telegram_web",
            title: "Public Telegram Channel (telegram_web)",
            status: checks.every((c) => c.pass) ? "PASS" : "FAIL",
            durationMs: Date.now() - started,
            payloadBytes: html.length,
            checks,
            samples: classified.map(({ item, cls }) => ({
              rawTitle: item.rawTitle,
              cleanName: cls.suggestedPayload.name,
              board: cls.suggestedPayload.examBody,
              parser: cls.suggestedPayload.suggestedParserKey,
              hosts: cls.detectedHosts,
              sourceUrl: item.sourceUrl,
            })),
          });
        } else {
          const checks: Check[] = [
            {
              name: `Detects ${mode.toUpperCase()} without bypassing`,
              pass: Boolean(blockReason),
              detail: blockReason ?? "Did not detect block",
            },
          ];
          suites.push({
            key: "telegram_web",
            title: `Public Telegram Channel (${mode.toUpperCase()} mode)`,
            status: checks.every((c) => c.pass) ? "PASS" : "FAIL",
            durationMs: Date.now() - started,
            payloadBytes: html.length,
            checks,
            samples: [],
          });
        }
      }

      if (target === "all" || target === "manual_import") {
        const started = Date.now();
        const checks: Check[] = [];
        const samples: SuiteResult["samples"] = [];

        if (body.manualUrl?.trim()) {
          const allowed = isAllowedLoopbackTarget(body.manualUrl.trim());
          if (!allowed) {
            return Response.json(
              {
                error:
                  "Manual test URL must point to localhost / 127.0.0.1 (e.g. /__discovery/manual/blocked).",
              },
              400,
            );
          }
          const manualRes = await fetchManualDiscoveryUrl(
            allowed.toString(),
            body.titleOverride?.trim() || undefined,
          );
          if (manualRes.kind === "OK") {
            const cls = classifyDiscoveredExam({
              rawTitle: manualRes.items.rawTitle,
              links: manualRes.items.links,
              existingCycles: [],
            });
            checks.push({
              name: "Custom Manual Import succeeded",
              pass: true,
              detail: `title="${manualRes.items.rawTitle}" · hosts=[${cls.detectedHosts.join(", ")}]`,
            });
            samples.push({
              rawTitle: manualRes.items.rawTitle,
              cleanName: cls.suggestedPayload.name,
              board: cls.suggestedPayload.examBody,
              parser: cls.suggestedPayload.suggestedParserKey,
              hosts: cls.detectedHosts,
              sourceUrl: manualRes.items.sourceUrl,
            });
          } else {
            const detail =
              manualRes.kind === "NOT_MODIFIED"
                ? "Not modified (304 cached)"
                : `${manualRes.reason} (try adding a Title Override!)`;
            checks.push({
              name: `Upstream returned ${manualRes.kind}`,
              pass: false,
              detail,
            });
          }
        } else {
          const officialOk = await fetchManualDiscoveryUrl(
            `${url.origin}/__discovery/manual/official-ok`,
          );
          const sarkariOk = await fetchManualDiscoveryUrl(
            `${url.origin}/__discovery/manual/sarkari-ok`,
          );
          const blockedNoOverride = await fetchManualDiscoveryUrl(
            `${url.origin}/__discovery/manual/blocked`,
          );
          const blockedWithOverride = await fetchManualDiscoveryUrl(
            `${url.origin}/__discovery/manual/blocked`,
            "SSC GD Constable Answer Key 2026",
          );
          const captchaNoOverride = await fetchManualDiscoveryUrl(
            `${url.origin}/__discovery/manual/captcha`,
          );
          const captchaWithOverride = await fetchManualDiscoveryUrl(
            `${url.origin}/__discovery/manual/captcha`,
            "RRB ALP CBT-1 Answer Key 2026",
          );

          for (const res of [
            officialOk,
            sarkariOk,
            blockedWithOverride,
            captchaWithOverride,
          ]) {
            if (res.kind === "OK") {
              const cls = classifyDiscoveredExam({
                rawTitle: res.items.rawTitle,
                links: res.items.links,
                existingCycles: [],
              });
              samples.push({
                rawTitle: res.items.rawTitle,
                cleanName: cls.suggestedPayload.name,
                board: cls.suggestedPayload.examBody,
                parser: cls.suggestedPayload.suggestedParserKey,
                hosts: cls.detectedHosts,
                sourceUrl: res.items.sourceUrl,
              });
            }
          }

          checks.push(
            {
              name: "Official portal URL extracts title & hosts",
              pass:
                officialOk.kind === "OK" &&
                officialOk.items.links.some((l) =>
                  l.url.includes("sscexams.cbexams.com"),
                ),
              detail:
                officialOk.kind === "OK"
                  ? officialOk.items.rawTitle
                  : officialOk.kind,
            },
            {
              name: "Sarkari post URL extracts RRB TCS iON link",
              pass:
                sarkariOk.kind === "OK" &&
                sarkariOk.items.links.some((l) =>
                  l.url.includes("rrb.digialm.com"),
                ),
              detail:
                sarkariOk.kind === "OK"
                  ? sarkariOk.items.rawTitle
                  : sarkariOk.kind,
            },
            {
              name: "HTTP 403 blocked without Title Override -> BLOCKED",
              pass: blockedNoOverride.kind === "BLOCKED",
              detail:
                blockedNoOverride.kind === "BLOCKED"
                  ? blockedNoOverride.reason
                  : blockedNoOverride.kind,
            },
            {
              name: "HTTP 403 blocked WITH Title Override -> added cleanly",
              pass:
                blockedWithOverride.kind === "OK" &&
                blockedWithOverride.items.rawTitle ===
                  "SSC GD Constable Answer Key 2026",
              detail:
                blockedWithOverride.kind === "OK"
                  ? `Fallback accepted: "${blockedWithOverride.items.rawTitle}"`
                  : blockedWithOverride.kind,
            },
            {
              name: "CAPTCHA gate without Title Override -> BLOCKED",
              pass: captchaNoOverride.kind === "BLOCKED",
              detail:
                captchaNoOverride.kind === "BLOCKED"
                  ? captchaNoOverride.reason
                  : captchaNoOverride.kind,
            },
            {
              name: "CAPTCHA gate WITH Title Override -> added cleanly",
              pass:
                captchaWithOverride.kind === "OK" &&
                captchaWithOverride.items.rawTitle ===
                  "RRB ALP CBT-1 Answer Key 2026",
              detail:
                captchaWithOverride.kind === "OK"
                  ? `Fallback accepted: "${captchaWithOverride.items.rawTitle}"`
                  : captchaWithOverride.kind,
            },
          );
        }

        suites.push({
          key: "manual_import",
          title: body.manualUrl?.trim()
            ? "Manual Import URL (Custom Test)"
            : "Manual Import URL (All 6 Cases)",
          status: checks.every((c) => c.pass) ? "PASS" : "FAIL",
          durationMs: Date.now() - started,
          checks,
          samples,
        });
      }

      return Response.json({
        allPass: suites.every((s) => s.status === "PASS"),
        suites,
        ranAt: new Date().toISOString(),
      });
    }

    // Built-in self-test verifying every scenario deterministically
    // --- Testing Dashboard & SSC CPO 2025 Calibration Lab (dev-only) ---
    if (pathname.startsWith("/__testing/")) {
      if (process.env.NODE_ENV === "production") {
        return Response.json(
          { error: "Testing Lab endpoints are disabled in production." },
          { status: 403 },
        );
      }
      try {
        if (pathname === "/__testing/status" && req.method === "GET") {
          const status = await getCpo2025LabStatus();
          return Response.json({
            ...status,
            hasReport: Boolean(lastVerificationReport),
            lastReportSummary: lastVerificationReport
              ? {
                  generatedAt: lastVerificationReport.generatedAt,
                  passed: lastVerificationReport.passed,
                  total: lastVerificationReport.total,
                  formulaLabel: lastVerificationReport.formulaLabel,
                }
              : null,
          });
        }
        if (pathname === "/__testing/cpo-2025/seed" && req.method === "POST") {
          const body = (await req.json().catch(() => ({}))) as {
            cohortSize?: number;
          };
          const seeded = await seedCpo2025Cohort(body.cohortSize);
          lastVerificationReport = null;
          return Response.json(seeded);
        }
        if (pathname === "/__testing/cpo-2025/reset" && req.method === "POST") {
          const result = await resetCpo2025Lab();
          lastVerificationReport = null;
          return Response.json(result);
        }
        if (
          pathname === "/__testing/cpo-2025/switch-formula" &&
          req.method === "POST"
        ) {
          const body = (await req.json().catch(() => ({}))) as {
            target?: string;
          };
          const target =
            body.target === "old_mean_sd" ? "old_mean_sd" : "equipercentile";
          const result = await switchLabPrimaryFormula(target);
          lastVerificationReport = null;
          return Response.json(result);
        }
        if (pathname === "/__testing/verify" && req.method === "POST") {
          const report = await runCpo2025VerificationSuite();
          lastVerificationReport = report;
          return Response.json(report);
        }
        if (pathname === "/__testing/cpo-2026/status" && req.method === "GET") {
          return Response.json(await getCpo2026BenchStatus());
        }
        if (pathname === "/__testing/cpo-2026/seed" && req.method === "POST") {
          const body = (await req.json().catch(() => ({}))) as {
            cohortSize?: number;
          };
          return Response.json(await seedCpo2026BenchCohort(body.cohortSize));
        }
        if (
          pathname === "/__testing/cpo-2026/verify" &&
          req.method === "POST"
        ) {
          return Response.json(await runCpo2026RankMitraBenchmark());
        }
        if (pathname === "/__testing/cpo-2026/reset" && req.method === "POST") {
          return Response.json(await resetCpo2026Bench());
        }
        if (pathname === "/__testing/report" && req.method === "GET") {
          if (!lastVerificationReport) {
            return Response.json(
              { error: "Run the verification suite first." },
              { status: 404 },
            );
          }
          const format = searchParams.get("format") === "csv" ? "csv" : "json";
          if (format === "csv") {
            const escCsv = (v: unknown) =>
              `"${String(v ?? "").replaceAll('"', '""')}"`;
            const lines = [
              ["check_id", "name", "pass", "metric", "detail"].join(","),
              ...lastVerificationReport.checks.map((c) =>
                [c.id, c.name, c.pass, c.metric, c.detail]
                  .map(escCsv)
                  .join(","),
              ),
              "",
              ["shift_key", "count", "raw_mean", "norm_mean", "delta_avg"].join(
                ",",
              ),
              ...lastVerificationReport.shiftComparison.map((s) =>
                [
                  s.shiftKey,
                  s.candidateCount,
                  s.rawMean,
                  s.normMean ?? "",
                  s.deltaAvg ?? "",
                ]
                  .map(escCsv)
                  .join(","),
              ),
            ];
            return new Response(lines.join("\n"), {
              headers: {
                "Content-Type": "text/csv; charset=utf-8",
                "Content-Disposition":
                  'attachment; filename="cpo-2025-verification-report.csv"',
              },
            });
          }
          return new Response(JSON.stringify(lastVerificationReport, null, 2), {
            headers: {
              "Content-Type": "application/json; charset=utf-8",
              "Content-Disposition":
                'attachment; filename="cpo-2025-verification-report.json"',
            },
          });
        }
        return Response.json(
          { error: "Unknown testing endpoint" },
          { status: 404 },
        );
      } catch (err) {
        return Response.json(
          {
            error:
              err instanceof Error
                ? err.message
                : "Testing Lab operation failed",
          },
          { status: 500 },
        );
      }
    }

    if (pathname === "/__self-test") {
      const [p1, p2] = findPairedEnckeysSameShift("selftest");
      const base = generateSheetPayload(p1.enckey, 1, { keyMode: "TENTATIVE" });
      const clean = generateSheetPayload(p1.enckey, 1, {
        keyMode: "FINAL_CLEAN",
      });
      const conf1 = generateSheetPayload(p1.enckey, 1, { keyMode: "CONFLICT" });
      const conf2 = generateSheetPayload(p2.enckey, 1, { keyMode: "CONFLICT" });
      const mass = generateSheetPayload(p1.enckey, 1, { keyMode: "MASS_FLIP" });
      const tamper = generateSheetPayload(p1.enckey, 1, { tamperChosen: true });
      const q4A = conf1.part.questions.find((q) => q.questionNo === 4);
      const q4B = conf2.part.questions.find((q) => q.questionNo === 4);
      const chosenSame = base.part.questions.every(
        (q, i) => q.chosenOption === clean.part.questions[i]?.chosenOption,
      );
      const q1Changed =
        base.part.questions[0]?.chosenOption !==
        tamper.part.questions[0]?.chosenOption;

      return Response.json({
        checks: [
          {
            name: "Deterministic Tentative Score",
            pass:
              base.overall.rawScore ===
              generateSheetPayload(p1.enckey, 1, { keyMode: "TENTATIVE" })
                .overall.rawScore,
            detail: `enckey=${p1.enckey} raw=${base.overall.rawScore}`,
          },
          {
            name: "FINAL_CLEAN preserves chosenOption",
            pass: chosenSame && clean.changedQuestions.length >= 2,
            detail: `changed Qs: [${clean.changedQuestions.join(", ")}]`,
          },
          {
            name: "CONFLICT splits paired shift students on Q4",
            pass:
              p1.testDate === p2.testDate &&
              p1.testTimeAndShift === p2.testTimeAndShift &&
              q4A?.officialOption !== q4B?.officialOption,
            detail: `${p1.enckey}->Opt ${q4A?.officialOption}, ${p2.enckey}->Opt ${q4B?.officialOption}`,
          },
          {
            name: "MASS_FLIP exceeds 15% cap",
            pass: mass.changedQuestions.length === 25,
            detail: `${mass.changedQuestions.length}/100 questions flipped (25%)`,
          },
          {
            name: "TAMPER_CHOSEN mutates Q1 chosenOption",
            pass: q1Changed,
            detail: `Q1 chosen ${base.part.questions[0]?.chosenOption} -> ${tamper.part.questions[0]?.chosenOption}`,
          },
        ],
      });
    }

    if (pathname === "/health") {
      const loaded = listLoadedTemplates(templateDir);
      return Response.json({
        status: loaded.length === 4 ? "ok" : "degraded",
        templatesLoaded: loaded.length,
        parts: loaded,
        port,
        keyMode: scenario.keyMode,
      });
    }

    if (pathname === "/") {
      const sampleKey = normalizeEncKey(
        getEncKeyParam(searchParams) ?? "1NkhnqSVJ4Pzudrwqas",
      );
      return new Response(renderMockDashboardHtml(url.origin, sampleKey), {
        headers: { "Content-Type": "text/html; charset=utf-8" },
      });
    }

    if (pathname === "/random") {
      const newKey = generateRandomEncKey();
      return Response.redirect(
        `${url.origin}${OFFICIAL_BASE_PATH}/ViewCandResponse.aspx?enckey=${encodeURIComponent(newKey)}`,
        302,
      );
    }

    // Serve static CSS/image assets from the corresponding *_files folder safely.
    const assetMatch = /^\/assets\/([1-4])\/(.+)$/.exec(pathname);
    if (assetMatch) {
      const part = Number(assetMatch[1]) as SscPartNumber;
      const rawName = decodeURIComponent(assetMatch[2] ?? "");
      if (rawName.includes("disable_rightclick")) {
        return new Response("", {
          status: 200,
          headers: { "Content-Type": "application/javascript; charset=utf-8" },
        });
      }
      const safeName = basename(rawName);
      if (
        safeName !== rawName ||
        !safeName ||
        safeName === "." ||
        safeName === ".."
      ) {
        return new Response("Forbidden", { status: 403 });
      }
      const root = resolve(templateDir, SSC_PART_META[part].assetsDir);
      const target = resolve(root, safeName);
      const rel = relative(root, target);
      if (rel.startsWith("..") || isAbsolute(rel) || !existsSync(target)) {
        return new Response("Not Found", { status: 404 });
      }
      const ext = extname(safeName).toLowerCase();
      return new Response(readFileSync(target), {
        headers: {
          "Content-Type": CONTENT_TYPES[ext] ?? "application/octet-stream",
          "Cache-Control": "public, max-age=3600",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }

    // Serve PART-A..PART-D Eduquity HTML (or JSON ground truth when ?format=json).
    const part = parsePartFromPathname(pathname);
    if (part !== null) {
      const started = Date.now();
      totalHits += 1;
      const hitKey = `${pathname}${url.search}`;
      hitsByUrl.set(hitKey, (hitsByUrl.get(hitKey) ?? 0) + 1);

      const enckey = normalizeEncKey(getEncKeyParam(searchParams));
      const payload = generateSheetPayload(enckey, part, {
        keyMode: scenario.keyMode,
        overrides: scenario.overrides,
        tamperChosen: scenario.tamperChosen,
      });

      if (searchParams.get("format") === "json") {
        pushLog({
          ts: new Date().toISOString(),
          status: 200,
          outcome: "JSON",
          keyMode: scenario.keyMode,
          enckey,
          part,
          url: req.url,
          latencyMs: Date.now() - started,
        });
        return Response.json(payload);
      }

      if (chaos.delayMs > 0) {
        const aborted = await sleepWithAbort(chaos.delayMs, req.signal);
        if (aborted) {
          pushLog({
            ts: new Date().toISOString(),
            status: 499,
            outcome: "ABORTED",
            keyMode: scenario.keyMode,
            enckey,
            part,
            url: req.url,
            latencyMs: Date.now() - started,
          });
          return new Response("Client Closed Request", { status: 499 });
        }
      }

      const roll = Math.random();
      const t503 = chaos.error503Rate;
      const t429 = t503 + chaos.error429Rate;
      const tBusy = t429 + chaos.busy200Rate;
      const tWrong = tBusy + chaos.wrongBoard200Rate;
      const tCutoff = tWrong + chaos.cutoff200Rate;

      const failPartsParam = (searchParams.get("failParts") ?? "")
        .split(",")
        .map((s) => Number(s.trim()))
        .filter((n) => n === 1 || n === 2 || n === 3 || n === 4);
      if (scenario.failParts.includes(part) || failPartsParam.includes(part)) {
        pushLog({
          ts: new Date().toISOString(),
          status: 503,
          outcome: "503",
          keyMode: scenario.keyMode,
          enckey,
          part,
          url: req.url,
          latencyMs: Date.now() - started,
        });
        return new Response(`Service Unavailable (PART-${part} forced 503)`, {
          status: 503,
          headers: {
            "Content-Type": "text/plain; charset=utf-8",
            "Retry-After": "15",
          },
        });
      }

      if (chaos.error503Rate > 0 && roll < t503) {
        pushLog({
          ts: new Date().toISOString(),
          status: 503,
          outcome: "503",
          keyMode: scenario.keyMode,
          enckey,
          part,
          url: req.url,
          latencyMs: Date.now() - started,
        });
        return new Response("Service Unavailable", {
          status: 503,
          headers: {
            "Content-Type": "text/plain; charset=utf-8",
            "Retry-After": "30",
          },
        });
      }

      if (chaos.error429Rate > 0 && roll < t429) {
        pushLog({
          ts: new Date().toISOString(),
          status: 429,
          outcome: "429",
          keyMode: scenario.keyMode,
          enckey,
          part,
          url: req.url,
          latencyMs: Date.now() - started,
        });
        return new Response("Too Many Requests", {
          status: 429,
          headers: {
            "Content-Type": "text/plain; charset=utf-8",
            "Retry-After": "60",
          },
        });
      }

      if (chaos.busy200Rate > 0 && roll < tBusy) {
        pushLog({
          ts: new Date().toISOString(),
          status: 200,
          outcome: "BUSY",
          keyMode: scenario.keyMode,
          enckey,
          part,
          url: req.url,
          latencyMs: Date.now() - started,
        });
        return new Response(
          "<!doctype html><html><head><title>Server Busy</title></head><body><h1>Server is busy, please try again later.</h1><p>Due to heavy traffic the response sheet could not be loaded right now.</p></body></html>",
          {
            status: 200,
            headers: {
              "Content-Type": "text/html; charset=utf-8",
              "Cache-Control": "no-store",
            },
          },
        );
      }

      if (chaos.wrongBoard200Rate > 0 && roll < tWrong) {
        pushLog({
          ts: new Date().toISOString(),
          status: 200,
          outcome: "WRONG_BOARD",
          keyMode: scenario.keyMode,
          enckey,
          part,
          url: req.url,
          latencyMs: Date.now() - started,
        });
        return new Response(
          "<!doctype html><html><head><title>Session Expired — Portal Login</title></head><body><form><h2>Candidate Login</h2><p>Your session has expired. Please login again.</p></form></body></html>",
          {
            status: 200,
            headers: {
              "Content-Type": "text/html; charset=utf-8",
              "Cache-Control": "no-store",
            },
          },
        );
      }

      const html = renderPatchedSscHtml({
        templateDir,
        payload,
        part,
        xssInject: scenario.xssInject,
        dropPartLinks: scenario.dropPartLinks,
      });

      if (chaos.cutoff200Rate > 0 && roll < tCutoff) {
        const cutAt = Math.max(200, Math.floor(html.length * 0.25));
        pushLog({
          ts: new Date().toISOString(),
          status: 200,
          outcome: "CUTOFF",
          keyMode: scenario.keyMode,
          enckey,
          part,
          url: req.url,
          latencyMs: Date.now() - started,
        });
        return new Response(html.slice(0, cutAt), {
          status: 200,
          headers: {
            "Content-Type": "text/html; charset=utf-8",
            "Cache-Control": "no-store",
          },
        });
      }

      pushLog({
        ts: new Date().toISOString(),
        status: 200,
        outcome: scenario.tamperChosen
          ? "TAMPER"
          : scenario.xssInject
            ? "XSS"
            : "OK",
        keyMode: scenario.keyMode,
        enckey,
        part,
        url: req.url,
        latencyMs: Date.now() - started,
      });

      const downloadParam = searchParams.get("download") === "1";
      return new Response(html, {
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store",
          ...(downloadParam
            ? {
                "Content-Disposition": `attachment; filename="mock-ssc-${enckey}-part${part}.html"`,
              }
            : {}),
        },
      });
    }

    if (pathname.toLowerCase().endsWith("/challenge_item.aspx")) {
      const qno = searchParams.get("qno") ?? "?";
      const enckey = normalizeEncKey(getEncKeyParam(searchParams));
      return new Response(
        `<!doctype html><html><body style="font-family:system-ui;padding:24px;"><h2>Mock Challenge Placeholder</h2><p>Question #${qno} · <code>enckey=${enckey}</code></p><p><a href="javascript:history.back()">← Back to Response Sheet</a></p></body></html>`,
        { headers: { "Content-Type": "text/html; charset=utf-8" } },
      );
    }

    return new Response("Not Found", { status: 404 });
  };
}

if (import.meta.main) {
  const port = Number(process.env.MOCK_SSC_PORT ?? 4010);
  const templateDir = process.env.SSC_TEMPLATE_DIR ?? DEFAULT_TEMPLATE_DIR;
  const loaded = listLoadedTemplates(templateDir);
  if (loaded.length === 0) {
    console.error(
      `[mock-ssc-server] No templates found in "${templateDir}". Set SSC_TEMPLATE_DIR.`,
    );
    process.exit(1);
  }

  const server = Bun.serve({
    port,
    idleTimeout: 180,
    fetch: createMockSscHandler({ templateDir, port }),
  });

  console.log(
    `[mock-ssc-server] Dashboard listening at http://localhost:${server.port}/ (${loaded.length}/4 templates loaded)`,
  );
  console.log(
    `[mock-ssc-server] Part A: http://localhost:${server.port}${OFFICIAL_BASE_PATH}/ViewCandResponse.aspx?enckey=1NkhnqSVJ4Pzudrwqas`,
  );
}
