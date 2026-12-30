import type {
  CreateExamBlueprintInput,
  DiscoverySuggestedPayload,
  ExamBlueprintDto,
  PaperLanguage,
  TieBreakerRule,
} from "@repo/shared";
import { asc, eq, getDb, schema } from "../../lib/infra/db";

const DEFAULT_TIE_BREAKERS: TieBreakerRule[] = [
  { order: 1, rule: "SECTION_SCORE", subject: "Subject-1" },
  { order: 2, rule: "NEGATIVE_MARKS" },
  { order: 3, rule: "DOB_OLDER_FIRST" },
  { order: 4, rule: "ALPHABETICAL_NAME" },
];

const ALL_15_LANGS: PaperLanguage[] = [
  "EN",
  "HI",
  "AS",
  "BN",
  "GU",
  "KN",
  "KOK",
  "ML",
  "MNI",
  "MR",
  "OR",
  "PA",
  "TA",
  "TE",
  "UR",
];

const SSC_GD_13_LANGS: PaperLanguage[] = [
  "EN",
  "HI",
  "AS",
  "BN",
  "GU",
  "KN",
  "ML",
  "MR",
  "OR",
  "PA",
  "TA",
  "TE",
  "UR",
];

export const STARTER_EXAM_BLUEPRINTS: CreateExamBlueprintInput[] = [
  {
    slugKey: "ssc-cpo-tier-1",
    displayName: "SSC CPO Tier 1",
    examBody: "SSC",
    regionType: "STATES_36",
    supportedLanguages: ["EN", "HI"],
    markingScheme: {
      rightMarks: "1.00000",
      wrongMarks: "0.25000",
      maxMarks: "200.00000",
      bonusPolicy: "INCLUDE_IN_TOTAL",
    },
    tieBreakerSequence: DEFAULT_TIE_BREAKERS,
    extraFieldsSchema: [],
    allowedHosts: ["sscexams.cbexams.com", "ssc.gov.in", "ssc.digialm.com"],
    challengeFeeInr: 100,
    parseFailureThresholdPct: "2.00000",
    objectionThresholds: null,
    defaultParserTemplateKey: "ssc-eduquity",
    defaultNormalizationPresetKey: "ssc-equipercentile-new",
    matchKeywords: ["SSC", "CPO"],
    hostPatterns: ["cbexams.com", "ssc.gov.in"],
    priority: 10,
    enabled: true,
    notes: "SSC SI CAPF / Delhi Police Paper-I (+1 / -0.25, Max 200).",
  },
  {
    slugKey: "ssc-cgl-tier-1",
    displayName: "SSC CGL Tier 1",
    examBody: "SSC",
    regionType: "STATES_36",
    supportedLanguages: ["EN", "HI"],
    markingScheme: {
      rightMarks: "2.00000",
      wrongMarks: "0.50000",
      maxMarks: "200.00000",
      bonusPolicy: "INCLUDE_IN_TOTAL",
    },
    tieBreakerSequence: DEFAULT_TIE_BREAKERS,
    extraFieldsSchema: [],
    allowedHosts: ["ssc.digialm.com", "sscexams.cbexams.com", "ssc.gov.in"],
    challengeFeeInr: 100,
    parseFailureThresholdPct: "2.00000",
    objectionThresholds: null,
    defaultParserTemplateKey: "tcs-ion-ssc",
    defaultNormalizationPresetKey: "ssc-equipercentile-new",
    matchKeywords: ["SSC", "CGL"],
    hostPatterns: ["digialm.com", "cbexams.com"],
    priority: 20,
    enabled: true,
    notes: "SSC Combined Graduate Level Tier 1 (+2 / -0.5, Max 200).",
  },
  {
    slugKey: "ssc-chsl-tier-1",
    displayName: "SSC CHSL Tier 1",
    examBody: "SSC",
    regionType: "STATES_36",
    supportedLanguages: ["EN", "HI"],
    markingScheme: {
      rightMarks: "2.00000",
      wrongMarks: "0.50000",
      maxMarks: "200.00000",
      bonusPolicy: "INCLUDE_IN_TOTAL",
    },
    tieBreakerSequence: DEFAULT_TIE_BREAKERS,
    extraFieldsSchema: [],
    allowedHosts: ["ssc.digialm.com", "sscexams.cbexams.com", "ssc.gov.in"],
    challengeFeeInr: 100,
    parseFailureThresholdPct: "2.00000",
    objectionThresholds: null,
    defaultParserTemplateKey: "tcs-ion-ssc",
    defaultNormalizationPresetKey: "ssc-equipercentile-new",
    matchKeywords: ["SSC", "CHSL"],
    hostPatterns: [],
    priority: 30,
    enabled: true,
    notes: "SSC Combined Higher Secondary Level Tier 1 (+2 / -0.5, Max 200).",
  },
  {
    slugKey: "ssc-gd-constable",
    displayName: "SSC GD Constable",
    examBody: "SSC",
    regionType: "STATES_36",
    supportedLanguages: SSC_GD_13_LANGS,
    markingScheme: {
      rightMarks: "2.00000",
      wrongMarks: "0.25000",
      maxMarks: "160.00000",
      bonusPolicy: "INCLUDE_IN_TOTAL",
    },
    tieBreakerSequence: DEFAULT_TIE_BREAKERS,
    extraFieldsSchema: [],
    allowedHosts: ["ssc.digialm.com", "sscexams.cbexams.com", "ssc.gov.in"],
    challengeFeeInr: 100,
    parseFailureThresholdPct: "2.00000",
    objectionThresholds: null,
    defaultParserTemplateKey: "tcs-ion-ssc",
    defaultNormalizationPresetKey: "ssc-equipercentile-new",
    matchKeywords: ["SSC", "GD"],
    hostPatterns: [],
    priority: 40,
    enabled: true,
    notes: "SSC GD Constable CBT (+2 / -0.25, Max 160, 13 languages).",
  },
  {
    slugKey: "ssc-selection-post",
    displayName: "SSC Selection Post",
    examBody: "SSC",
    regionType: "STATES_36",
    supportedLanguages: ["EN", "HI"],
    markingScheme: {
      rightMarks: "2.00000",
      wrongMarks: "0.50000",
      maxMarks: "200.00000",
      bonusPolicy: "INCLUDE_IN_TOTAL",
    },
    tieBreakerSequence: DEFAULT_TIE_BREAKERS,
    extraFieldsSchema: [],
    allowedHosts: ["sscexams.cbexams.com", "ssc.gov.in", "ssc.digialm.com"],
    challengeFeeInr: 100,
    parseFailureThresholdPct: "2.00000",
    objectionThresholds: null,
    defaultParserTemplateKey: "ssc-eduquity",
    defaultNormalizationPresetKey: "ssc-equipercentile-new",
    matchKeywords: ["SSC", "SELECTION POST"],
    hostPatterns: [],
    priority: 50,
    enabled: true,
    notes: "SSC Selection Post Phase exams (+2 / -0.5, Max 200).",
  },
  {
    slugKey: "rrb-ntpc-cbt-1",
    displayName: "RRB NTPC CBT-1",
    examBody: "RRB",
    regionType: "RRB_ZONES_21",
    supportedLanguages: ALL_15_LANGS,
    markingScheme: {
      rightMarks: "1.00000",
      wrongMarks: "0.33333",
      maxMarks: "100.00000",
      bonusPolicy: "DROPPED_ALL",
    },
    tieBreakerSequence: DEFAULT_TIE_BREAKERS,
    extraFieldsSchema: [],
    allowedHosts: ["rrb.digialm.com", "www.rrbapply.gov.in", "rrbcdg.gov.in"],
    challengeFeeInr: 50,
    parseFailureThresholdPct: "2.00000",
    objectionThresholds: null,
    defaultParserTemplateKey: "tcs-ion-rrb",
    defaultNormalizationPresetKey: "rrb-ntpc-mean-sd",
    matchKeywords: ["RRB", "NTPC"],
    hostPatterns: ["rrb.digialm.com"],
    priority: 60,
    enabled: true,
    notes: "Railway RRB NTPC CBT-1 (+1 / -1/3, 21 RRB Zones, 15 languages).",
  },
  {
    slugKey: "rrb-group-d",
    displayName: "RRB Group D",
    examBody: "RRB",
    regionType: "RRB_ZONES_21",
    supportedLanguages: ALL_15_LANGS,
    markingScheme: {
      rightMarks: "1.00000",
      wrongMarks: "0.33333",
      maxMarks: "100.00000",
      bonusPolicy: "DROPPED_ALL",
    },
    tieBreakerSequence: DEFAULT_TIE_BREAKERS,
    extraFieldsSchema: [
      {
        key: "ccaaQualified",
        label: "CCAA Qualified (Course Completed Act Apprentices)",
        type: "boolean",
        required: false,
      },
      {
        key: "nacPercentage",
        label: "NAC Percentage",
        type: "decimal",
        required: false,
      },
    ],
    allowedHosts: ["rrb.digialm.com", "www.rrbapply.gov.in", "rrbcdg.gov.in"],
    challengeFeeInr: 50,
    parseFailureThresholdPct: "2.00000",
    objectionThresholds: null,
    defaultParserTemplateKey: "tcs-ion-rrb",
    defaultNormalizationPresetKey: "rrb-groupd-equipercentile",
    matchKeywords: ["RRB", "GROUP D"],
    hostPatterns: [],
    priority: 70,
    enabled: true,
    notes: "RRB Group D with CCAA/NAC extra fields & equipercentile formula.",
  },
  {
    slugKey: "up-police-constable",
    displayName: "UP Police Constable",
    examBody: "UPPRPB",
    regionType: "STATES_36",
    supportedLanguages: ["EN", "HI"],
    markingScheme: {
      rightMarks: "2.00000",
      wrongMarks: "0.50000",
      maxMarks: "300.00000",
      bonusPolicy: "INCLUDE_IN_TOTAL",
    },
    tieBreakerSequence: DEFAULT_TIE_BREAKERS,
    extraFieldsSchema: [],
    allowedHosts: ["uppbpb.gov.in"],
    challengeFeeInr: 0,
    parseFailureThresholdPct: "2.00000",
    objectionThresholds: null,
    defaultParserTemplateKey: null,
    defaultNormalizationPresetKey: "state-z-score",
    matchKeywords: ["UP", "POLICE", "CONSTABLE"],
    hostPatterns: ["uppbpb.gov.in"],
    priority: 80,
    enabled: true,
    notes: "UPPRPB Constable written exam (+2 / -0.5, Max 300).",
  },
];

export type ExamBlueprintRow = typeof schema.examConfigTemplates.$inferSelect;

export function toExamBlueprintDto(row: ExamBlueprintRow): ExamBlueprintDto {
  return {
    id: row.id,
    slugKey: row.slugKey,
    displayName: row.displayName,
    examBody: row.examBody,
    regionType: row.regionType,
    supportedLanguages: row.supportedLanguages,
    markingScheme: row.markingScheme,
    tieBreakerSequence: row.tieBreakerSequence,
    extraFieldsSchema: row.extraFieldsSchema,
    allowedHosts: row.allowedHosts,
    challengeFeeInr: row.challengeFeeInr,
    parseFailureThresholdPct: row.parseFailureThresholdPct,
    objectionThresholds: row.objectionThresholds ?? null,
    defaultParserTemplateKey: row.defaultParserTemplateKey,
    defaultNormalizationPresetKey: row.defaultNormalizationPresetKey,
    matchKeywords: row.matchKeywords,
    hostPatterns: row.hostPatterns,
    priority: row.priority,
    enabled: row.enabled,
    notes: row.notes,
    updatedBy: row.updatedBy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * Matches an exam title + detected hosts against enabled DB blueprints in priority order.
 * All keywords in `matchKeywords` must appear (case-insensitive substring / normalized spaces);
 * if `hostPatterns` is set, at least one host must match when hosts are present.
 */
export function matchExamBlueprint<
  T extends Pick<
    ExamBlueprintDto,
    | "id"
    | "displayName"
    | "matchKeywords"
    | "hostPatterns"
    | "priority"
    | "enabled"
  >,
>(title: string, detectedHosts: string[], blueprints: T[]): T | null {
  const normalizedTitle = title
    .toUpperCase()
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ");
  const hostText = detectedHosts.map((h) => h.toLowerCase()).join(" ");

  const ordered = [...blueprints]
    .filter((b) => b.enabled && b.matchKeywords.length > 0)
    .sort((a, b) => a.priority - b.priority);

  for (const bp of ordered) {
    const allKeywordsMatch = bp.matchKeywords.every((kw) => {
      const target = kw.toUpperCase().replace(/[-_]+/g, " ").trim();
      return target.length > 0 && normalizedTitle.includes(target);
    });
    if (!allKeywordsMatch) continue;

    if (bp.hostPatterns.length > 0 && detectedHosts.length > 0) {
      const hostMatch = bp.hostPatterns.some((pat) => {
        const clean = pat.toLowerCase().trim();
        return clean.length > 0 && hostText.includes(clean);
      });
      if (!hostMatch) continue;
    }

    return bp;
  }

  return null;
}

/** Applies a matched DB blueprint onto a discovery suggestedPayload, hiding fallback Verify flags. */
export function applyBlueprintToDiscoveryPayload(
  base: DiscoverySuggestedPayload,
  detectedHosts: string[],
  blueprint: ExamBlueprintDto,
): DiscoverySuggestedPayload {
  const mergedHosts = [
    ...new Set([
      ...detectedHosts,
      ...blueprint.allowedHosts
        .map((h) => h.toLowerCase().trim())
        .filter(Boolean),
    ]),
  ];
  const verifyFlags = base.verifyFlags.filter(
    (f) =>
      f !== "MARKING_SCHEME" &&
      f !== "PARSER_TEMPLATE" &&
      f !== "ALLOWED_HOSTS",
  );
  if (mergedHosts.length === 0) verifyFlags.push("ALLOWED_HOSTS");

  return {
    ...base,
    examBody: blueprint.examBody,
    regionType: blueprint.regionType,
    supportedLanguages: blueprint.supportedLanguages,
    markingScheme: blueprint.markingScheme,
    challengeFeeInr: blueprint.challengeFeeInr ?? null,
    suggestedParserKey:
      blueprint.defaultParserTemplateKey ?? base.suggestedParserKey,
    normalizationPresetKey: blueprint.defaultNormalizationPresetKey ?? null,
    allowedHosts: mergedHosts,
    confidence: "HIGH",
    verifyFlags,
    isSupportedBoard: true,
    blueprintId: blueprint.id,
    blueprintName: blueprint.displayName,
  };
}

export async function listEnabledExamBlueprints(): Promise<ExamBlueprintDto[]> {
  const db = getDb();
  if (!db) return [];
  const rows = await db
    .select()
    .from(schema.examConfigTemplates)
    .where(eq(schema.examConfigTemplates.enabled, true))
    .orderBy(
      asc(schema.examConfigTemplates.priority),
      asc(schema.examConfigTemplates.displayName),
    );
  return rows.map(toExamBlueprintDto);
}

export async function ensureStarterExamBlueprintsSeeded(): Promise<number> {
  const db = getDb();
  if (!db) return 0;
  let inserted = 0;
  for (const bp of STARTER_EXAM_BLUEPRINTS) {
    const [row] = await db
      .insert(schema.examConfigTemplates)
      .values({
        slugKey: bp.slugKey,
        displayName: bp.displayName,
        examBody: bp.examBody,
        regionType: bp.regionType,
        supportedLanguages: bp.supportedLanguages,
        markingScheme: bp.markingScheme,
        tieBreakerSequence: bp.tieBreakerSequence,
        extraFieldsSchema: bp.extraFieldsSchema,
        allowedHosts: bp.allowedHosts,
        challengeFeeInr: bp.challengeFeeInr ?? null,
        parseFailureThresholdPct: bp.parseFailureThresholdPct,
        objectionThresholds: bp.objectionThresholds ?? null,
        defaultParserTemplateKey: bp.defaultParserTemplateKey ?? null,
        defaultNormalizationPresetKey: bp.defaultNormalizationPresetKey ?? null,
        matchKeywords: bp.matchKeywords,
        hostPatterns: bp.hostPatterns,
        priority: bp.priority,
        enabled: bp.enabled,
        notes: bp.notes ?? null,
      })
      .onConflictDoNothing()
      .returning({ id: schema.examConfigTemplates.id });
    if (row?.id) inserted++;
  }
  return inserted;
}
