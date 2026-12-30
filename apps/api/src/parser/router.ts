import type {
  ParsedResponseSheet,
  ParserFingerprint,
  ParserProfileConfig,
  ParserStrategyType,
  SelectorTraceEntry,
  VariantRouteDiagnostic,
} from "@repo/shared";
import { load } from "cheerio";
import { isHostAllowed } from "../ingestion/fetch/ssrf";
import { querySelectorEntry, roundMs } from "./selectors/query";
import { dispatchTraceStrategy } from "./strategies/registry";
import type { StrategyContext } from "./strategies/types";

export interface RoutableParserVariant {
  variantId: string;
  profileId: string;
  version: number;
  variantKey: string;
  label: string;
  strategyType: ParserStrategyType;
  priority: number;
  enabled: boolean;
  fingerprint: ParserFingerprint;
  profile: ParserProfileConfig;
}

export interface FingerprintScoreResult {
  score: number | null;
  disqualifiedReason: string | null;
}

export interface RouterExecutionResult {
  winner: RoutableParserVariant | null;
  parsed: ParsedResponseSheet | null;
  trace: SelectorTraceEntry[];
  diagnostics: VariantRouteDiagnostic[];
  totalDurationMs: number;
}

/**
 * Scores a variant's declarative fingerprint against loaded HTML + optional source URL.
 * Returns `score: null` when disqualified by `forbiddenSelectors` or missing `requiredSelectors`.
 */
export function scoreVariantFingerprint(
  $: ReturnType<typeof load>,
  htmlLower: string,
  fingerprint: ParserFingerprint,
  sourceUrl?: string,
): FingerprintScoreResult {
  for (const forbidden of fingerprint.forbiddenSelectors) {
    const matched = querySelectorEntry($, forbidden);
    if (matched.elements.length > 0) {
      return {
        score: null,
        disqualifiedReason: `Matched forbidden selector: ${forbidden.expr}`,
      };
    }
  }

  let score = 0;

  if (sourceUrl && fingerprint.hostPatterns.length > 0) {
    try {
      const host = new URL(sourceUrl).hostname;
      if (isHostAllowed(host, fingerprint.hostPatterns)) {
        score += 50;
      }
    } catch {
      // Ignore malformed preview URL
    }
  }

  for (const req of fingerprint.requiredSelectors) {
    const matched = querySelectorEntry($, req);
    if (matched.elements.length === 0) {
      return {
        score: null,
        disqualifiedReason: `Missing required selector: ${req.expr}`,
      };
    }
    score += 20;
  }

  for (const marker of fingerprint.textMarkers) {
    if (htmlLower.includes(marker.toLowerCase())) {
      score += 10;
    }
  }

  return { score, disqualifiedReason: null };
}

/**
 * Evaluates active cycle variants by fingerprint, executes top match, and falls back
 * automatically to the next qualified variant when parse/invariant checks fail.
 */
export function routeAndParseWithVariants(options: {
  html: string;
  variants: RoutableParserVariant[];
  sourceUrl?: string;
  strategyContext?: StrategyContext;
}): RouterExecutionResult {
  const totalStart = performance.now();
  const $ = load(options.html, { xmlMode: false });
  const htmlLower = options.html.toLowerCase();

  const scored = options.variants.map((variant) => {
    if (!variant.enabled) {
      return {
        variant,
        score: null as number | null,
        disqualifiedReason: "Variant disabled",
      };
    }
    const fp = variant.fingerprint ??
      variant.profile.fingerprint ?? {
        hostPatterns: [],
        requiredSelectors: [],
        forbiddenSelectors: [],
        textMarkers: [],
      };
    const res = scoreVariantFingerprint($, htmlLower, fp, options.sourceUrl);
    return {
      variant,
      score: res.score,
      disqualifiedReason: res.disqualifiedReason,
    };
  });

  // Sort qualified variants by fingerprint score DESC, priority ASC, version DESC.
  const qualified = scored
    .filter((item) => item.score !== null)
    .sort((a, b) => {
      const scoreDiff = (b.score ?? 0) - (a.score ?? 0);
      if (scoreDiff !== 0) return scoreDiff;
      const prioDiff = a.variant.priority - b.variant.priority;
      if (prioDiff !== 0) return prioDiff;
      return b.variant.version - a.variant.version;
    });

  const diagMap = new Map<string, VariantRouteDiagnostic>();
  for (const item of scored) {
    diagMap.set(item.variant.variantId, {
      variantId: item.variant.variantId,
      profileId: item.variant.profileId,
      version: item.variant.version,
      variantKey: item.variant.variantKey,
      label: item.variant.label,
      strategyType: item.variant.strategyType,
      priority: item.variant.priority,
      enabled: item.variant.enabled,
      fingerprintScore: item.score,
      disqualifiedReason: item.disqualifiedReason,
      attempted: false,
      succeeded: false,
      durationMs: 0,
      error: null,
    });
  }

  let winner: RoutableParserVariant | null = null;
  let parsed: ParsedResponseSheet | null = null;
  let winnerTrace: SelectorTraceEntry[] = [];

  for (const item of qualified) {
    const v = item.variant;
    const diag = diagMap.get(v.variantId);
    if (!diag) continue;
    diag.attempted = true;

    const attemptRes = dispatchTraceStrategy(options.html, v.profile, {
      ...options.strategyContext,
      sourceUrl: options.sourceUrl,
      variantKey: v.variantKey,
    });
    diag.durationMs = attemptRes.durationMs;

    const minQ =
      v.fingerprint?.minQuestionCount ??
      v.profile.fingerprint?.minQuestionCount ??
      1;

    if (!attemptRes.parsed) {
      diag.error = attemptRes.error ?? "Parse failed";
      if (!winnerTrace.length) winnerTrace = attemptRes.trace;
      continue;
    }

    if (attemptRes.parsed.questions.length < minQ) {
      diag.questionCount = attemptRes.parsed.questions.length;
      diag.error = `Parsed ${attemptRes.parsed.questions.length} question(s), below minQuestionCount (${minQ})`;
      if (!winnerTrace.length) winnerTrace = attemptRes.trace;
      continue;
    }

    diag.succeeded = true;
    diag.questionCount = attemptRes.parsed.questions.length;
    winner = v;
    parsed = attemptRes.parsed;
    winnerTrace = attemptRes.trace;
    break;
  }

  // Return diagnostics ordered by qualified score rank first, then disqualified.
  const diagnostics: VariantRouteDiagnostic[] = [
    ...qualified
      .map((q) => diagMap.get(q.variant.variantId))
      .filter((d): d is VariantRouteDiagnostic => Boolean(d)),
    ...scored
      .filter((s) => s.score === null)
      .map((s) => diagMap.get(s.variant.variantId))
      .filter((d): d is VariantRouteDiagnostic => Boolean(d)),
  ];

  return {
    winner,
    parsed,
    trace: winnerTrace,
    diagnostics,
    totalDurationMs: roundMs(performance.now() - totalStart),
  };
}
