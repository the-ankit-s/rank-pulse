import {
  type CutoffLabel,
  cmpDecimal,
  formatDecimal,
  type Gender,
  type HorizontalCategory,
  INDIAN_STATES_UTS,
  NORMALIZED_SUBJECTS,
  PAPER_LANGUAGE_CODES,
  type PaperLanguage,
  parseDecimal,
  QUESTION_FLIP_STATES,
  type QuestionFlipState,
  type RegionCode,
  type SubmissionOutcome,
  VERTICAL_CATEGORIES,
  type VerticalCategory,
} from "@repo/shared";

export interface SampleRankerRow {
  rank: number;
  rollNumber: string;
  candidateName: string;
  shiftKey: string;
  verticalCategory: VerticalCategory;
  horizontalCategory: HorizontalCategory;
  gender: Gender;
  regionCode: RegionCode;
  paperLanguage: PaperLanguage;
  rawScore: string;
  normalizedScore: string;
  isCurrentCandidate: boolean;
}

export interface SampleQuestionDiffRow {
  questionId: string;
  subject: (typeof NORMALIZED_SUBJECTS)[number];
  tentativeKey: string;
  finalKey: string;
  chosenOption: string;
  scoreDelta: string;
  flipState: QuestionFlipState;
}

export interface CutoffPreferenceItem {
  id: string;
  label: string;
  group: string;
  vacancies: number;
  cutoffLow: string;
  cutoffMid: string;
  cutoffHigh: string;
}

export const SAMPLE_SHIFTS = [
  "2026-09-12|Shift 1",
  "2026-09-12|Shift 2",
  "2026-09-13|Shift 1",
  "2026-09-13|Shift 2",
] as const;

export const SAMPLE_SUBMISSION: SubmissionOutcome = {
  submissionId: "00000000-0000-4000-8000-000000000501",
  quarantineId: null,
  isQuarantined: false,
  quarantineReasons: [],
  metadata: {
    candidateName: "Priya Sharma",
    rollNumber: "2201099887",
    dob: "1999-05-14",
    examDate: "2026-09-12",
    examTime: "09:00 AM - 10:00 AM",
    venue: "iON Digital Zone IDZ Sector 62 Noida",
    examSubject: "SSC CGL Tier 1",
  },
  score: {
    rawScore: "148.50000",
    bonusMarks: "4.00000",
    bonusIncludedInTotal: true,
    totalScore: "148.50000",
    accuracyPct: "85.22727",
    attemptedCount: 88,
    unattemptedCount: 10,
    rightCount: 75,
    wrongCount: 13,
  },
  subjectBreakdown: [
    {
      subject: "Subject-1",
      attempted: 24,
      unattempted: 1,
      right: 22,
      wrong: 2,
      bonus: 0,
      dropped: 0,
      marks: "43.00000",
      subjectRank: 112,
    },
    {
      subject: "Subject-2",
      attempted: 18,
      unattempted: 6,
      right: 12,
      wrong: 6,
      bonus: 1,
      dropped: 0,
      marks: "23.00000",
      subjectRank: 340,
    },
    {
      subject: "Subject-3",
      attempted: 23,
      unattempted: 2,
      right: 21,
      wrong: 2,
      bonus: 0,
      dropped: 0,
      marks: "41.00000",
      subjectRank: 95,
    },
    {
      subject: "Subject-4",
      attempted: 23,
      unattempted: 1,
      right: 20,
      wrong: 3,
      bonus: 1,
      dropped: 0,
      marks: "41.50000",
      subjectRank: 188,
    },
  ],
  parserProfileVersion: 2,
};

export const SAMPLE_NORMALIZED_BAND = {
  low: "152.10000",
  mid: "154.62000",
  high: "157.14000",
  sampleCount: 1420,
  lowSample: false,
} as const;

export const SAMPLE_MARKING_SCHEME = {
  rightMarks: "2.00000",
  wrongMarks: "0.50000",
  maxMarks: "200.00000",
} as const;

export const SAMPLE_PREFERENCE_CATALOG: CutoffPreferenceItem[] = [
  {
    id: "aso-mea",
    label: "ASO — Ministry of External Affairs",
    group: "Group B",
    vacancies: 120,
    cutoffLow: "158.00000",
    cutoffMid: "162.50000",
    cutoffHigh: "166.00000",
  },
  {
    id: "aso-css",
    label: "ASO — Central Secretariat Service",
    group: "Group B",
    vacancies: 480,
    cutoffLow: "150.00000",
    cutoffMid: "154.00000",
    cutoffHigh: "157.50000",
  },
  {
    id: "it-inspector",
    label: "Inspector — Income Tax (CBDT)",
    group: "Group B",
    vacancies: 210,
    cutoffLow: "153.00000",
    cutoffMid: "156.50000",
    cutoffHigh: "160.00000",
  },
  {
    id: "auditor-cag",
    label: "Auditor — CAG",
    group: "Group C",
    vacancies: 640,
    cutoffLow: "140.00000",
    cutoffMid: "145.00000",
    cutoffHigh: "149.00000",
  },
  {
    id: "tax-assistant",
    label: "Tax Assistant — CBIC",
    group: "Group C",
    vacancies: 920,
    cutoffLow: "136.00000",
    cutoffMid: "141.00000",
    cutoffHigh: "144.50000",
  },
];

export function evaluateCutoffLabel(
  candidateMidScore: string,
  pref: CutoffPreferenceItem,
): CutoffLabel {
  const score = parseDecimal(candidateMidScore);
  const high = parseDecimal(pref.cutoffHigh);
  const low = parseDecimal(pref.cutoffLow);
  if (cmpDecimal(score, high) >= 0) return "SAFE";
  if (cmpDecimal(score, low) >= 0) return "BORDERLINE";
  return "REACH";
}

export function generateSampleRankers(count = 500): SampleRankerRow[] {
  const firstNames = [
    "Aarav",
    "Priya",
    "Rohan",
    "Ananya",
    "Vikram",
    "Sneha",
    "Karan",
    "Neha",
    "Arjun",
    "Divya",
  ];
  const lastNames = [
    "Sharma",
    "Verma",
    "Patel",
    "Singh",
    "Kumar",
    "Nair",
    "Reddy",
    "Iyer",
    "Gupta",
    "Joshi",
  ];
  const horizontalPool: HorizontalCategory[] = [
    "NONE",
    "NONE",
    "NONE",
    "EX_SM",
    "OH",
    "VH",
    "HH",
    "OTHER_PWD",
  ];
  const genderPool: Gender[] = ["MALE", "FEMALE", "NONE"];

  const rows: SampleRankerRow[] = [];
  for (let i = 0; i < count; i++) {
    const isCurrent = i === 41;
    const rawScaled = 190_00000n - BigInt(i) * 18_500n;
    const normScaled = rawScaled + 612_000n - BigInt(i % 7) * 80_000n;

    rows.push({
      rank: i + 1,
      rollNumber: isCurrent ? "2201099887" : `22010${String(10000 + i)}`,
      candidateName: isCurrent
        ? "Priya Sharma"
        : `${firstNames[i % firstNames.length]} ${lastNames[(i * 3) % lastNames.length]}`,
      shiftKey: SAMPLE_SHIFTS[i % SAMPLE_SHIFTS.length] as string,
      verticalCategory: isCurrent
        ? "UR"
        : (VERTICAL_CATEGORIES[
            i % VERTICAL_CATEGORIES.length
          ] as VerticalCategory),
      horizontalCategory: isCurrent
        ? "NONE"
        : (horizontalPool[i % horizontalPool.length] as HorizontalCategory),
      gender: isCurrent
        ? "FEMALE"
        : (genderPool[i % genderPool.length] as Gender),
      regionCode: isCurrent
        ? "UP"
        : (INDIAN_STATES_UTS[i % INDIAN_STATES_UTS.length]?.code ?? "DL"),
      paperLanguage: isCurrent
        ? "EN"
        : (PAPER_LANGUAGE_CODES[
            i % PAPER_LANGUAGE_CODES.length
          ] as PaperLanguage),
      rawScore: isCurrent ? "148.50000" : formatDecimal(rawScaled),
      normalizedScore: isCurrent ? "154.62000" : formatDecimal(normScaled),
      isCurrentCandidate: isCurrent,
    });
  }
  return rows;
}

const FLIP_DELTA_MAP: Record<QuestionFlipState, string> = {
  WRONG_TO_RIGHT: "+2.50000",
  RIGHT_TO_BONUS: "0.00000",
  WRONG_TO_DROPPED: "+0.50000",
  RIGHT_TO_WRONG: "-2.50000",
  UNATTEMPTED_TO_BONUS: "+2.00000",
};

export function generateSampleQuestionDiffs(
  count = 100,
): SampleQuestionDiffRow[] {
  const rows: SampleQuestionDiffRow[] = [];
  for (let i = 0; i < count; i++) {
    const flipState = QUESTION_FLIP_STATES[
      i % QUESTION_FLIP_STATES.length
    ] as QuestionFlipState;
    rows.push({
      questionId: `Q${9001 + i}`,
      subject: NORMALIZED_SUBJECTS[i % NORMALIZED_SUBJECTS.length] as
        | "Subject-1"
        | "Subject-2"
        | "Subject-3"
        | "Subject-4",
      tentativeKey: String((i % 4) + 1),
      finalKey: flipState.includes("BONUS")
        ? "Bonus"
        : flipState.includes("DROPPED")
          ? "Dropped"
          : String(((i + 1) % 4) + 1),
      chosenOption:
        flipState === "UNATTEMPTED_TO_BONUS" ? "--" : String((i % 4) + 1),
      scoreDelta: FLIP_DELTA_MAP[flipState],
      flipState,
    });
  }
  return rows;
}
