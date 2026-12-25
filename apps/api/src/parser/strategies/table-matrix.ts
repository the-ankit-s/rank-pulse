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
import { applyHtmlPreTransforms } from "../pre-transforms";
import { validateSectionCounts } from "../validate";
import {
  buildParsedOptions,
  extractAllMetadata,
  type ParserStrategyHandler,
  queryEntry,
  resolveOptionCanonicalKey,
  roundMs,
  type StrategyContext,
} from "./types";

type TableMatrixProfile = Extract<
  ParserProfileConfig,
  { strategyType: "table_matrix" }
>;

function resolveColumnIndex(
  headers: string[],
  logicalKey: string,
  aliases: Record<string, string[]>,
): number {
  const candidates = [logicalKey, ...(aliases[logicalKey] ?? [])].map((s) =>
    s.trim().toLowerCase(),
  );
  for (let i = 0; i < headers.length; i++) {
    const h = headers[i] ?? "";
    if (candidates.some((c) => h === c || h.includes(c))) {
      return i;
    }
  }
  return -1;
}

function executeTableMatrix(
  html: string,
  profile: TableMatrixProfile,
  ctx?: StrategyContext,
): TracedParseResult {
  const start = performance.now();
  const cleaned = applyHtmlPreTransforms(html, profile.preTransforms);
  const $ = load(cleaned, { xmlMode: false });

  const { metadata, failedFields, trace } = extractAllMetadata($, profile);
  const cfg = profile.tableMatrix;

  const tableRes = queryEntry($, cfg.tableSelector);
  const tableEl = tableRes.elements[0];
  if (!tableEl) {
    failedFields.push("tableMatrix.tableSelector");
    return {
      parsed: null,
      trace,
      durationMs: roundMs(performance.now() - start),
      error: `Failed to extract required fields: ${failedFields.join(", ")}`,
      code: "PARSE_FAILED",
      failedFields,
    };
  }

  const $table = $(tableEl);
  const headerRowEl = cfg.headerRowSelector
    ? queryEntry($, cfg.headerRowSelector, $table).elements[0]
    : $table.find("thead tr, tr").first().toArray()[0];

  const headers = headerRowEl
    ? $(headerRowEl)
        .find("th, td")
        .toArray()
        .map((c) => $(c).text().replace(/\s+/g, " ").trim().toLowerCase())
    : [];

  const qidIdx = resolveColumnIndex(
    headers,
    cfg.columns.questionId,
    cfg.headerAliases,
  );
  const chosenIdx = resolveColumnIndex(
    headers,
    cfg.columns.chosenOption,
    cfg.headerAliases,
  );
  const secIdx = cfg.columns.section
    ? resolveColumnIndex(headers, cfg.columns.section, cfg.headerAliases)
    : -1;
  const keyIdx = cfg.columns.officialKey
    ? resolveColumnIndex(headers, cfg.columns.officialKey, cfg.headerAliases)
    : -1;
  const statusIdx = cfg.columns.statusToken
    ? resolveColumnIndex(headers, cfg.columns.statusToken, cfg.headerAliases)
    : -1;
  const optIdx = cfg.columns.optionTexts
    ? resolveColumnIndex(headers, cfg.columns.optionTexts, cfg.headerAliases)
    : -1;

  if (qidIdx < 0 || chosenIdx < 0) {
    if (qidIdx < 0) failedFields.push("tableMatrix.columns.questionId");
    if (chosenIdx < 0) failedFields.push("tableMatrix.columns.chosenOption");
    return {
      parsed: null,
      trace,
      durationMs: roundMs(performance.now() - start),
      error: `Table header mismatch: ${failedFields.join(", ")}`,
      code: "PARSE_FAILED",
      failedFields,
    };
  }

  const dataRowEls = cfg.dataRowSelector
    ? queryEntry($, cfg.dataRowSelector, $table).elements
    : $table
        .find("tbody tr, tr")
        .toArray()
        .filter((tr) => tr !== headerRowEl);

  const questions: ParsedQuestion[] = [];
  for (const rowEl of dataRowEls) {
    const cells = $(rowEl).find("td").toArray();
    if (cells.length === 0) continue;

    const qid = $(cells[qidIdx] as never)
      .text()
      .replace(/\s+/g, " ")
      .trim();
    if (!qid) continue;

    const chosenOption = $(cells[chosenIdx] as never)
      .text()
      .replace(/\s+/g, " ")
      .trim();
    const rawSection =
      secIdx >= 0 && cells[secIdx]
        ? $(cells[secIdx]).text().replace(/\s+/g, " ").trim()
        : "";
    const officialKey =
      keyIdx >= 0 && cells[keyIdx]
        ? $(cells[keyIdx]).text().replace(/\s+/g, " ").trim()
        : "";
    const rawStatusToken =
      statusIdx >= 0 && cells[statusIdx]
        ? $(cells[statusIdx]).text().replace(/\s+/g, " ").trim()
        : "";
    const rawOpts =
      optIdx >= 0 && cells[optIdx]
        ? $(cells[optIdx])
            .text()
            .split("|")
            .map((s) => s.trim())
            .filter(Boolean)
        : [];

    const normalizedSubject = tryNormalizeSection(
      rawSection,
      profile.sectionMap,
      profile.defaultSubject,
    );
    if (!normalizedSubject) {
      if (profile.skipUnknownSections) continue;
      throw new ParseFailureError(`Unmapped section header: "${rawSection}"`, [
        "tableMatrix.columns.section",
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
      questionId: qid,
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

  trace.push({
    field: "tableMatrix.rows",
    matchedIndex: questions.length > 0 ? 0 : null,
    selectorCount: 1,
    matchedType: cfg.tableSelector.type,
    matchCount: questions.length,
    extractedPreview: `${questions.length} row(s) (${headers.join(", ").slice(0, 60)})`,
    status: questions.length > 0 ? "MATCHED" : "FAILED",
    durationMs: roundMs(performance.now() - start),
  });

  if (failedFields.length > 0 || questions.length === 0) {
    if (questions.length === 0) failedFields.push("tableMatrix.dataRows");
    return {
      parsed: null,
      trace,
      durationMs: roundMs(performance.now() - start),
      error: `Table matrix parse failed: ${failedFields.join(", ")}`,
      code: "PARSE_FAILED",
      failedFields,
    };
  }

  const warnings = validateSectionCounts(
    questions,
    profile.expectedSectionCounts,
  );
  const parsed: ParsedResponseSheet = {
    metadata: metadata as ParsedStudentMetadata,
    questions,
    declaredChecksum: null,
    answerDigestSha256: computeAnswerDigest(questions),
    strategyType: "table_matrix",
    ...(ctx?.variantKey ? { variantKey: ctx.variantKey } : {}),
    ...(warnings.length > 0 ? { warnings } : {}),
  };

  return { parsed, trace, durationMs: roundMs(performance.now() - start) };
}

export const tableMatrixStrategy: ParserStrategyHandler<TableMatrixProfile> = {
  strategyType: "table_matrix",
  parse(html, profile, ctx) {
    const res = executeTableMatrix(html, profile, ctx);
    if (!res.parsed) {
      throw new ParseFailureError(
        res.error ?? "Table matrix parse failed",
        res.failedFields ?? [],
        res.code,
      );
    }
    return res.parsed;
  },
  trace(html, profile, ctx) {
    return executeTableMatrix(html, profile, ctx);
  },
};
