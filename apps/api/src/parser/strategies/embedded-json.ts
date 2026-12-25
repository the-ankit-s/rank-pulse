import type {
  ParsedQuestion,
  ParsedResponseSheet,
  ParsedStudentMetadata,
  ParserProfileConfig,
} from "@repo/shared";
import { load } from "cheerio";
import {
  computeAnswerDigest,
  ParseFailureError,
  type TracedParseResult,
} from "../engine";
import { classifyStatusToken, tryNormalizeSection } from "../normalizers";
import { execSafeRegex } from "../safe-regex";
import { validateSectionCounts } from "../validate";
import {
  buildParsedOptions,
  type ParserStrategyHandler,
  queryEntry,
  resolveOptionCanonicalKey,
  roundMs,
  type StrategyContext,
} from "./types";

type EmbeddedJsonProfile = Extract<
  ParserProfileConfig,
  { strategyType: "embedded_json" }
>;

const FORBIDDEN_PATH_SEGMENTS = new Set([
  "__proto__",
  "constructor",
  "prototype",
]);

/**
 * Safe dot-path reader with prototype-pollution blocking. Never executes eval or dynamic code.
 */
export function readSafeDotPath(root: unknown, dotPath: string): unknown {
  const trimmed = dotPath.trim();
  if (!trimmed) return root;
  const segments = trimmed.split(".").filter(Boolean);
  let cursor: unknown = root;
  for (const seg of segments) {
    if (FORBIDDEN_PATH_SEGMENTS.has(seg)) {
      throw new ParseFailureError(
        `Forbidden dot-path segment "${seg}"`,
        ["embeddedJson.path"],
        "FORBIDDEN_PATH",
      );
    }
    if (cursor === null || typeof cursor !== "object") return undefined;
    if (Array.isArray(cursor)) {
      if (!/^\d+$/.test(seg)) return undefined;
      cursor = cursor[Number(seg)];
    } else if (Object.hasOwn(cursor, seg)) {
      cursor = (cursor as Record<string, unknown>)[seg];
    } else {
      return undefined;
    }
  }
  return cursor;
}

function asString(val: unknown): string {
  if (val === null || val === undefined) return "";
  return String(val).replace(/\s+/g, " ").trim();
}

function executeEmbeddedJson(
  html: string,
  profile: EmbeddedJsonProfile,
  ctx?: StrategyContext,
): TracedParseResult {
  const start = performance.now();
  const cfg = profile.embeddedJson;
  const $ = load(html, { xmlMode: false });

  let sourceText = html;
  if (cfg.scriptSelector) {
    const res = queryEntry($, cfg.scriptSelector);
    sourceText = res.elements
      .map((el) => $(el).html() ?? $(el).text())
      .join("\n");
  }

  const rawMatch = execSafeRegex(
    cfg.extractionRegex,
    sourceText,
    cfg.regexGroup,
  );
  if (!rawMatch) {
    return {
      parsed: null,
      trace: [
        {
          field: "embeddedJson.extractionRegex",
          matchedIndex: null,
          selectorCount: 1,
          matchedType: null,
          matchCount: 0,
          extractedPreview: null,
          status: "FAILED",
          durationMs: roundMs(performance.now() - start),
        },
      ],
      durationMs: roundMs(performance.now() - start),
      error: "Embedded JSON extraction regex did not match",
      code: "PARSE_FAILED",
      failedFields: ["embeddedJson.extractionRegex"],
    };
  }

  let data: unknown;
  try {
    data = JSON.parse(rawMatch);
  } catch (err) {
    return {
      parsed: null,
      trace: [],
      durationMs: roundMs(performance.now() - start),
      error: `Invalid embedded JSON payload: ${err instanceof Error ? err.message : "Syntax error"}`,
      code: "PARSE_FAILED",
      failedFields: ["embeddedJson.payload"],
    };
  }

  const root = readSafeDotPath(data, cfg.rootPath);
  const failedFields: string[] = [];
  const meta: Partial<ParsedStudentMetadata> = {};
  const metaKeys: (keyof ParsedStudentMetadata)[] = [
    "candidateName",
    "rollNumber",
    "dob",
    "examDate",
    "examTime",
    "venue",
    "examSubject",
  ];

  for (const key of metaKeys) {
    const path = cfg.candidatePathMap[key];
    if (!path) {
      meta[key] = "";
      continue;
    }
    const val = asString(readSafeDotPath(root, path));
    if (!val) {
      if (key === "dob" && profile.metadata.dob.optional) {
        meta[key] = "";
      } else {
        failedFields.push(`metadata.${key}`);
      }
    } else {
      meta[key] = val;
    }
  }

  const rawQuestions = readSafeDotPath(root, cfg.questionsPath);
  if (!Array.isArray(rawQuestions) || rawQuestions.length === 0) {
    failedFields.push("embeddedJson.questionsPath");
  }

  if (failedFields.length > 0) {
    return {
      parsed: null,
      trace: [],
      durationMs: roundMs(performance.now() - start),
      error: `Embedded JSON missing required fields: ${failedFields.join(", ")}`,
      code: "PARSE_FAILED",
      failedFields,
    };
  }

  const qMap = cfg.questionPathMap;
  const questions: ParsedQuestion[] = [];
  for (const item of rawQuestions as unknown[]) {
    const questionId = asString(readSafeDotPath(item, qMap.questionId));
    if (!questionId) continue;

    const rawSection = qMap.section
      ? asString(readSafeDotPath(item, qMap.section))
      : "";
    const chosenOption = asString(readSafeDotPath(item, qMap.chosenOption));
    const officialKey = qMap.officialKey
      ? asString(readSafeDotPath(item, qMap.officialKey))
      : "";
    const rawStatusToken = qMap.statusToken
      ? asString(readSafeDotPath(item, qMap.statusToken))
      : "";
    const rawOptionsVal = qMap.optionsPath
      ? readSafeDotPath(item, qMap.optionsPath)
      : [];
    const rawOpts = Array.isArray(rawOptionsVal)
      ? rawOptionsVal.map((o) => asString(o))
      : [];

    const normalizedSubject = tryNormalizeSection(
      rawSection,
      profile.sectionMap,
      profile.defaultSubject,
    );
    if (!normalizedSubject) {
      if (profile.skipUnknownSections) continue;
      throw new ParseFailureError(`Unmapped section header: "${rawSection}"`, [
        "embeddedJson.questionPathMap.section",
      ]);
    }

    const options = buildParsedOptions(rawOpts, profile.optionNormalizer);
    const status = classifyStatusToken(
      rawStatusToken,
      chosenOption,
      officialKey,
      profile.tokenMap,
    );

    questions.push({
      questionId,
      rawSection,
      normalizedSubject,
      chosenOption,
      officialKey,
      rawStatusToken,
      status,
      options,
      chosenCanonicalOptionKey: resolveOptionCanonicalKey(
        chosenOption,
        options,
        profile.optionNormalizer,
      ),
      officialCanonicalOptionKey: resolveOptionCanonicalKey(
        officialKey,
        options,
        profile.optionNormalizer,
      ),
    });
  }

  const warnings = validateSectionCounts(
    questions,
    profile.expectedSectionCounts,
  );
  const parsed: ParsedResponseSheet = {
    metadata: meta as ParsedStudentMetadata,
    questions,
    declaredChecksum: null,
    answerDigestSha256: computeAnswerDigest(questions),
    strategyType: "embedded_json",
    ...(ctx?.variantKey ? { variantKey: ctx.variantKey } : {}),
    ...(warnings.length > 0 ? { warnings } : {}),
  };

  return {
    parsed,
    trace: [
      {
        field: "embeddedJson.extractionRegex",
        matchedIndex: 0,
        selectorCount: 1,
        matchedType: null,
        matchCount: 1,
        extractedPreview: `${rawMatch.length} bytes JSON`,
        status: "MATCHED",
        durationMs: roundMs(performance.now() - start),
      },
      {
        field: "embeddedJson.questions",
        matchedIndex: 0,
        selectorCount: 1,
        matchedType: null,
        matchCount: questions.length,
        extractedPreview: `${questions.length} question(s)`,
        status: questions.length > 0 ? "MATCHED" : "FAILED",
        durationMs: roundMs(performance.now() - start),
      },
    ],
    durationMs: roundMs(performance.now() - start),
  };
}

export const embeddedJsonStrategy: ParserStrategyHandler<EmbeddedJsonProfile> =
  {
    strategyType: "embedded_json",
    parse(html, profile, ctx) {
      const res = executeEmbeddedJson(html, profile, ctx);
      if (!res.parsed) {
        throw new ParseFailureError(
          res.error ?? "Embedded JSON parse failed",
          res.failedFields ?? [],
          res.code,
        );
      }
      return res.parsed;
    },
    trace(html, profile, ctx) {
      return executeEmbeddedJson(html, profile, ctx);
    },
  };
