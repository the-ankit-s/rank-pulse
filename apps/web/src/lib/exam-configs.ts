import type { ExtraFieldDef, PaperLanguage, RegionType } from "@repo/shared";
import { PAPER_LANGUAGE_CODES } from "@repo/shared";

export interface ExamCycleUiConfig {
  id: string;
  name: string;
  examBody: string;
  regionType: RegionType;
  supportedLanguages: readonly PaperLanguage[];
  challengeFeeInr: number | null;
  rightMarks: string;
  wrongMarks: string;
  maxMarks: string;
  extraFields: readonly ExtraFieldDef[];
}

export const EXAM_CYCLE_CONFIGS: readonly ExamCycleUiConfig[] = [
  {
    id: "00000000-0000-4000-8000-000000000101",
    name: "SSC CGL Tier 1 (2026)",
    examBody: "SSC",
    regionType: "STATES_36",
    supportedLanguages: PAPER_LANGUAGE_CODES,
    challengeFeeInr: 100,
    rightMarks: "2.00000",
    wrongMarks: "0.50000",
    maxMarks: "200.00000",
    extraFields: [],
  },
  {
    id: "00000000-0000-4000-8000-000000000102",
    name: "RRB Group-D (2026)",
    examBody: "RRB",
    regionType: "RRB_ZONES_21",
    supportedLanguages: PAPER_LANGUAGE_CODES,
    challengeFeeInr: 50,
    rightMarks: "1.00000",
    wrongMarks: "0.33333",
    maxMarks: "100.00000",
    extraFields: [
      {
        key: "ccaaQualified",
        label: "CCAA Qualified",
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
  },
];

export function getExamCycleConfig(id: string): ExamCycleUiConfig {
  return (
    EXAM_CYCLE_CONFIGS.find((cfg) => cfg.id === id) ??
    (EXAM_CYCLE_CONFIGS[0] as ExamCycleUiConfig)
  );
}
