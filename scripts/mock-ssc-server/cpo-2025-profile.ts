import { createHash } from "node:crypto";
import type {
  Gender,
  PaperLanguage,
  SubjectScore,
  VerticalCategory,
} from "../../packages/shared/src/index";

export const CPO_2025_LAB_SLUG = "ssc-cpo-paper-1-2025";
export const CPO_2025_LAB_NAME = "SSC CPO Paper 1 (2025) — Calibration Lab";
export const CPO_2025_SYNTHETIC_TAG = "ssc-cpo-2025-calibrated";
export const CPO_2025_ALLOWED_SIZES = [360, 480, 960, 1200] as const;
export type Cpo2025CohortSize = (typeof CPO_2025_ALLOWED_SIZES)[number];

export const CPO_2025_SUBJECT_LABELS = {
  "Subject-1": "PART-A · Reasoning",
  "Subject-2": "PART-B · Gen. Awareness",
  "Subject-3": "PART-C · Quant",
  "Subject-4": "PART-D · English",
} as const;

export interface Cpo2025ShiftSpec {
  shiftKey: string;
  examDateIso: string;
  examTime: string;
  /** Target mean raw score out of 200 (lower = harder). */
  targetMean: number;
  /** Target standard deviation across candidates in this shift. */
  targetSd: number;
  difficultyNote:
    | "Hard"
    | "Moderate-Hard"
    | "Moderate"
    | "Easy-Moderate"
    | "Easy";
}

/**
 * Official published SSC CPO 2025 Paper 1 reference parameters.
 * Dates: 09–12 Dec 2025 (4 days × 3 shifts = 12 shifts).
 * Marking: 200 questions (4×50), +1.00 right, -0.25 wrong, 2 hours.
 * Vacancies: 3,073 total (SI Delhi Police & CAPFs).
 * Result declared: 30 Mar 2026 (44,067 Male + 4,320 Female shortlisted).
 *
 * NOTE: Individual student response sheets are NOT public; cohorts generated
 * from this profile are deterministic calibrated synthetic records clearly tagged
 * with extraFields.syntheticLab = "ssc-cpo-2025-calibrated".
 */
export const CPO_2025_PROFILE = {
  examSlug: CPO_2025_LAB_SLUG,
  examName: CPO_2025_LAB_NAME,
  examBody: "SSC",
  examStartIso: "2025-12-09T03:30:00.000Z",
  examEndIso: "2025-12-12T13:30:00.000Z",
  totalVacancies: 3073,
  approxAppeared: "1.76–1.80 lakh (~30–31% attendance)",
  resultDeclaredDate: "30 Mar 2026",
  maxMarks: 200,
  questionsPerSubject: 50,
  rightMarks: "1.00000",
  wrongMarks: "0.25000",
  minSampleForNorm: 30,
  qualifyingFloors: {
    UR: 60,
    OBC: 50,
    EWS: 50,
    SC: 40,
    ST: 40,
  },
  shortlistedTotals: {
    male: 44067,
    female: 4320,
    departmentalMale: 228,
  },
  officialCutoffs: [
    {
      category: "UR",
      male: "119.47517",
      female: "128.01610",
      maleShortlisted: null,
      femaleShortlisted: 743,
    },
    {
      category: "OBC",
      male: "115.03056",
      female: "124.22057",
      maleShortlisted: 15858,
      femaleShortlisted: 1601,
    },
    {
      category: "EWS",
      male: "114.60334",
      female: "126.55856",
      maleShortlisted: 6678,
      femaleShortlisted: 660,
    },
    {
      category: "SC",
      male: "88.95159",
      female: "100.91972",
      maleShortlisted: 9518,
      femaleShortlisted: 867,
    },
    {
      category: "ST",
      male: "89.06346",
      female: "95.19641",
      maleShortlisted: 4771,
      femaleShortlisted: 426,
    },
    {
      category: "ESM",
      male: "40.00000",
      female: "40.00000",
      maleShortlisted: 2267,
      femaleShortlisted: 23,
    },
  ] as const,
  shifts: [
    {
      shiftKey: "12 Dec 2025|09:00 AM (Shift-1)",
      examDateIso: "2025-12-12T03:30:00.000Z",
      examTime: "09:00 AM (Shift-1)",
      targetMean: 88,
      targetSd: 23,
      difficultyNote: "Hard",
    },
    {
      shiftKey: "10 Dec 2025|01:30 PM (Shift-2)",
      examDateIso: "2025-12-10T08:00:00.000Z",
      examTime: "01:30 PM (Shift-2)",
      targetMean: 91,
      targetSd: 24,
      difficultyNote: "Hard",
    },
    {
      shiftKey: "12 Dec 2025|05:00 PM (Shift-3)",
      examDateIso: "2025-12-12T11:30:00.000Z",
      examTime: "05:00 PM (Shift-3)",
      targetMean: 94,
      targetSd: 23,
      difficultyNote: "Moderate-Hard",
    },
    {
      shiftKey: "10 Dec 2025|05:00 PM (Shift-3)",
      examDateIso: "2025-12-10T11:30:00.000Z",
      examTime: "05:00 PM (Shift-3)",
      targetMean: 96,
      targetSd: 24,
      difficultyNote: "Moderate-Hard",
    },
    {
      shiftKey: "09 Dec 2025|05:00 PM (Shift-3)",
      examDateIso: "2025-12-09T11:30:00.000Z",
      examTime: "05:00 PM (Shift-3)",
      targetMean: 98,
      targetSd: 25,
      difficultyNote: "Moderate",
    },
    {
      shiftKey: "11 Dec 2025|05:00 PM (Shift-3)",
      examDateIso: "2025-12-11T11:30:00.000Z",
      examTime: "05:00 PM (Shift-3)",
      targetMean: 99,
      targetSd: 24,
      difficultyNote: "Moderate",
    },
    {
      shiftKey: "12 Dec 2025|01:30 PM (Shift-2)",
      examDateIso: "2025-12-12T08:00:00.000Z",
      examTime: "01:30 PM (Shift-2)",
      targetMean: 101,
      targetSd: 25,
      difficultyNote: "Moderate",
    },
    {
      shiftKey: "09 Dec 2025|01:30 PM (Shift-2)",
      examDateIso: "2025-12-09T08:00:00.000Z",
      examTime: "01:30 PM (Shift-2)",
      targetMean: 103,
      targetSd: 24,
      difficultyNote: "Easy-Moderate",
    },
    {
      shiftKey: "10 Dec 2025|09:00 AM (Shift-1)",
      examDateIso: "2025-12-10T03:30:00.000Z",
      examTime: "09:00 AM (Shift-1)",
      targetMean: 105,
      targetSd: 25,
      difficultyNote: "Easy-Moderate",
    },
    {
      shiftKey: "11 Dec 2025|01:30 PM (Shift-2)",
      examDateIso: "2025-12-11T08:00:00.000Z",
      examTime: "01:30 PM (Shift-2)",
      targetMean: 107,
      targetSd: 24,
      difficultyNote: "Easy",
    },
    {
      shiftKey: "11 Dec 2025|09:00 AM (Shift-1)",
      examDateIso: "2025-12-11T03:30:00.000Z",
      examTime: "09:00 AM (Shift-1)",
      targetMean: 109,
      targetSd: 25,
      difficultyNote: "Easy",
    },
    {
      shiftKey: "09 Dec 2025|09:00 AM (Shift-1)",
      examDateIso: "2025-12-09T03:30:00.000Z",
      examTime: "09:00 AM (Shift-1)",
      targetMean: 112,
      targetSd: 24,
      difficultyNote: "Easy",
    },
  ] satisfies Cpo2025ShiftSpec[],
} as const;

export const WRONG_QUESTION_SEED_SHIFT =
  CPO_2025_PROFILE.shifts[0]?.shiftKey ?? "12 Dec 2025|09:00 AM (Shift-1)";
export const WRONG_QUESTION_SEED_ID = "CPO25-Q52-DISPUTED";
export const WRONG_QUESTION_OFFICIAL_KEY = "A";
export const WRONG_QUESTION_RIVAL_KEY = "C";

const FIRST_NAMES = [
  "Aarav",
  "Vihaan",
  "Arjun",
  "Rohan",
  "Karan",
  "Harsh",
  "Nikhil",
  "Aditya",
  "Vikram",
  "Deepak",
  "Saurabh",
  "Manish",
  "Ananya",
  "Priya",
  "Kavya",
  "Sneha",
  "Pooja",
  "Neha",
  "Riya",
  "Divya",
  "Siddharth",
  "Abhishek",
  "Prashant",
  "Akash",
  "Rahul",
  "Anjali",
  "Shruti",
  "Megha",
  "Sumit",
  "Gaurav",
] as const;

const LAST_NAMES = [
  "Sharma",
  "Verma",
  "Singh",
  "Kumar",
  "Yadav",
  "Gupta",
  "Patel",
  "Chauhan",
  "Mishra",
  "Tiwari",
  "Pandey",
  "Meena",
  "Joshi",
  "Thakur",
  "Rawat",
  "Reddy",
  "Nair",
  "Das",
  "Kulkarni",
  "Deshmukh",
] as const;

const VENUES = [
  "iON Digital Zone IDZ Sector 62, Noida, UP",
  "TCS Digital Zone, Rohini Sector 16, Delhi",
  "Digialm Assessment Hub, Jaipur, Rajasthan",
  "Sarojini Digital Exam Centre, Lucknow, UP",
  "Patna Digital Assessment Centre, Bihar",
  "Apex Digital Zone, Bhopal, MP",
  "Shree Sai Digital Hub, Pune, Maharashtra",
  "Salt Lake iON Digital Zone, Kolkata, WB",
] as const;

const REGIONS = [
  "DL",
  "UP",
  "RJ",
  "BR",
  "HR",
  "MP",
  "MH",
  "WB",
  "UK",
  "JH",
] as const;
const LANGUAGES: PaperLanguage[] = ["EN", "HI"];

function seedFromString(input: string): number {
  return createHash("sha256").update(input, "utf8").digest().readUInt32BE(0);
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(rng: () => number): number {
  const u1 = Math.max(1e-7, rng());
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

/** Exact fixed-point quarter-mark scoring (+1 right/bonus, -0.25 wrong) using BigInt. */
export function formatExactCpo2025Score(
  right: number,
  wrong: number,
  bonus = 0,
): string {
  const quarterUnits = (right + bonus) * 4 - wrong;
  const scaled = BigInt(quarterUnits) * 25_000n;
  const neg = scaled < 0n;
  const abs = neg ? -scaled : scaled;
  return `${neg ? "-" : ""}${abs / 100_000n}.${(abs % 100_000n).toString().padStart(5, "0")}`;
}

export function formatExactPct(num: number, den: number): string {
  if (den <= 0) return "0.00000";
  const scaled =
    (BigInt(num) * 100n * 100_000n + BigInt(den) / 2n) / BigInt(den);
  return `${scaled / 100_000n}.${(scaled % 100_000n).toString().padStart(5, "0")}`;
}

function deterministicUuid(seedKey: string): string {
  const hex = createHash("sha256").update(seedKey, "utf8").digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export interface CalibratedResponseRow {
  questionId: string;
  normalizedSubject: "Subject-1" | "Subject-2" | "Subject-3" | "Subject-4";
  chosenOption: string;
  officialKey: string;
  status: "RIGHT" | "WRONG" | "UNATTEMPTED" | "BONUS" | "DROPPED";
}

export interface CalibratedCandidate {
  id: string;
  rollNumber: string;
  candidateName: string;
  dobIso: string;
  examDateIso: string;
  examTime: string;
  shiftKey: string;
  venue: string;
  verticalCategory: VerticalCategory;
  horizontalCategory: "NONE" | "EX_SM";
  gender: Gender;
  regionCode: string;
  paperLanguage: PaperLanguage;
  isQuarantined: boolean;
  isVerified: boolean;
  rawScore: string;
  bonusMarks: string;
  accuracyPct: string;
  attemptedCount: number;
  unattemptedCount: number;
  rightCount: number;
  wrongCount: number;
  subjectBreakdown: SubjectScore[];
  sampleTag?:
    | "HARDEST_SHIFT"
    | "MEDIAN_SHIFT"
    | "EASIEST_SHIFT"
    | "TIED_PAIR_A"
    | "TIED_PAIR_B"
    | "BORDERLINE_UR_CUTOFF"
    | "QUARANTINED_TAMPER";
  /** Compact response subset including consensus wrong question + representative Qs. */
  responses: CalibratedResponseRow[];
}

function pickCategory(rng: () => number): VerticalCategory {
  const p = rng();
  if (p < 0.28) return "UR";
  if (p < 0.62) return "OBC";
  if (p < 0.74) return "EWS";
  if (p < 0.9) return "SC";
  return "ST";
}

function pickGender(rng: () => number): Gender {
  // Mirrors official shortlist ratio (~91% Male, ~9% Female)
  return rng() < 0.9 ? "MALE" : "FEMALE";
}

/**
 * Generates subject-wise counts strictly obeying 50 questions per subject,
 * exact fixed-point scoring (+1 / -0.25), and optional bonus question.
 */
function buildSubjectCountsForTarget(
  rng: () => number,
  targetScore: number,
  bonusQ: boolean,
): {
  subjectBreakdown: SubjectScore[];
  right: number;
  wrong: number;
  unattempted: number;
  bonus: number;
  attempted: number;
  rawScore: string;
  accuracyPct: string;
} {
  // Realistic SSC CPO section weights (Reasoning & English highest, GK lowest)
  const weights = [0.29, 0.16, 0.26, 0.29] as const;
  const clampedTarget = Math.max(12, Math.min(188, targetScore));
  const subjects: SubjectScore[] = [];
  let totR = 0;
  let totW = 0;
  let totU = 0;
  let totB = 0;

  for (let sIdx = 0; sIdx < 4; sIdx++) {
    const subjKey = `Subject-${sIdx + 1}` as SubjectScore["subject"];
    const w = weights[sIdx] ?? 0.25;
    const isBonusSubj = bonusQ && sIdx === 1;
    const maxScoredQ = isBonusSubj ? 49 : 50;

    // Solve roughly: R - 0.25*W ≈ target * w, with R + W <= maxScoredQ
    const subjTarget = Math.max(
      2,
      Math.min(maxScoredQ - 1, clampedTarget * w + gaussian(rng) * 3.2),
    );
    const desiredAttempt = Math.max(
      Math.ceil(subjTarget),
      Math.min(
        maxScoredQ,
        Math.round(subjTarget * (1.28 + rng() * 0.28) + (sIdx === 1 ? -4 : 4)),
      ),
    );
    const right = Math.max(
      0,
      Math.min(
        desiredAttempt,
        Math.round((subjTarget + 0.25 * desiredAttempt) / 1.25),
      ),
    );
    const wrong = Math.max(
      0,
      Math.min(maxScoredQ - right, desiredAttempt - right),
    );
    const bonus = isBonusSubj ? 1 : 0;
    const unattempted = Math.max(0, 50 - right - wrong - bonus);
    const attempted = right + wrong;
    const marks = formatExactCpo2025Score(right, wrong, bonus);

    totR += right;
    totW += wrong;
    totU += unattempted;
    totB += bonus;

    subjects.push({
      subject: subjKey,
      right,
      wrong,
      unattempted,
      bonus,
      dropped: 0,
      attempted,
      marks,
      subjectRank: null,
    });
  }

  return {
    subjectBreakdown: subjects,
    right: totR,
    wrong: totW,
    unattempted: totU,
    bonus: totB,
    attempted: totR + totW,
    rawScore: formatExactCpo2025Score(totR, totW, totB),
    accuracyPct: formatExactPct(totR, totR + totW),
  };
}

export function generateCpo2025CalibratedCohort(
  cohortSize: Cpo2025CohortSize,
): {
  candidates: CalibratedCandidate[];
  quarantinedCount: number;
  tiedPairRawScore: string;
} {
  const rng = mulberry32(seedFromString(`ssc-cpo-2025:cohort:${cohortSize}`));
  const shiftCount = CPO_2025_PROFILE.shifts.length;
  const perShift = Math.floor(cohortSize / shiftCount);
  const candidates: CalibratedCandidate[] = [];

  let seq = 1;
  let tiedScoreRef: {
    subjectBreakdown: SubjectScore[];
    rawScore: string;
    right: number;
    wrong: number;
    unattempted: number;
    bonus: number;
    attempted: number;
    accuracyPct: string;
  } | null = null;

  for (let sIdx = 0; sIdx < shiftCount; sIdx++) {
    const shift = CPO_2025_PROFILE.shifts[sIdx]!;
    const count = sIdx < cohortSize % shiftCount ? perShift + 1 : perShift;

    for (let i = 0; i < count; i++) {
      const id = deterministicUuid(
        `cpo2025:${cohortSize}:${shift.shiftKey}:${i}`,
      );
      const rollNumber = `220525${String(seq).padStart(6, "0")}`;
      seq += 1;

      const first = FIRST_NAMES[Math.floor(rng() * FIRST_NAMES.length)]!;
      const last = LAST_NAMES[Math.floor(rng() * LAST_NAMES.length)]!;
      const candidateName = `${first} ${last}`.toUpperCase();
      const verticalCategory: VerticalCategory =
        sIdx === 7 && i === 0 ? "UR" : pickCategory(rng);
      const gender: Gender = sIdx === 7 && i === 0 ? "MALE" : pickGender(rng);
      const horizontalCategory =
        verticalCategory !== "UR" && rng() < 0.03 ? "EX_SM" : "NONE";

      // Category skill offset mirrors realistic SSC score stratification
      const catOffset =
        verticalCategory === "UR"
          ? 9
          : verticalCategory === "OBC"
            ? 5
            : verticalCategory === "EWS"
              ? 4
              : -12;
      const genderOffset = gender === "FEMALE" ? 4 : 0;

      // Special reproducible edge-case probes
      let sampleTag: CalibratedCandidate["sampleTag"];
      let targetScore =
        shift.targetMean +
        catOffset +
        genderOffset +
        gaussian(rng) * shift.targetSd;

      const isTiedA = sIdx === 5 && i === 0;
      const isTiedB = sIdx === 5 && i === 1;
      const isBorderlineUr = sIdx === 7 && i === 0;
      const isHardSample = sIdx === 0 && i === 2;
      const isEasySample = sIdx === shiftCount - 1 && i === 2;

      if (isBorderlineUr) {
        targetScore = 119.5;
        sampleTag = "BORDERLINE_UR_CUTOFF";
      } else if (isHardSample) {
        sampleTag = "HARDEST_SHIFT";
      } else if (isEasySample) {
        sampleTag = "EASIEST_SHIFT";
      } else if (isTiedA) {
        sampleTag = "TIED_PAIR_A";
        targetScore = 104.0;
      } else if (isTiedB) {
        sampleTag = "TIED_PAIR_B";
      } else if (sIdx === 5 && i === 2) {
        sampleTag = "MEDIAN_SHIFT";
      }

      const injectBonusQ =
        shift.shiftKey === (CPO_2025_PROFILE.shifts[2]?.shiftKey ?? "");
      let scored = buildSubjectCountsForTarget(rng, targetScore, injectBonusQ);
      if (isTiedA) {
        tiedScoreRef = scored;
      } else if (isTiedB && tiedScoreRef) {
        scored = tiedScoreRef;
      }

      // Deterministic DOB between 1998 and 2004
      const dobYear = 1998 + Math.floor(rng() * 6);
      const dobMonth = 1 + Math.floor(rng() * 12);
      const dobDay = 1 + Math.floor(rng() * 27);
      const dobIso = `${dobYear}-${String(dobMonth).padStart(2, "0")}-${String(dobDay).padStart(2, "0")}T00:00:00.000Z`;

      // Seed consensus wrong question on the hardest shift (ensures >= 35 attempts, ~78% rival C, ~12% official A -> HIGH_OBJECTION_PRIORITY)
      const responses: CalibratedResponseRow[] = [];
      if (shift.shiftKey === WRONG_QUESTION_SEED_SHIFT) {
        const rollQ = rng();
        const chosen =
          i < 32
            ? rollQ < 0.78
              ? WRONG_QUESTION_RIVAL_KEY
              : rollQ < 0.9
                ? WRONG_QUESTION_OFFICIAL_KEY
                : "B"
            : WRONG_QUESTION_RIVAL_KEY;
        responses.push({
          questionId: WRONG_QUESTION_SEED_ID,
          normalizedSubject: "Subject-2",
          chosenOption: chosen,
          officialKey: WRONG_QUESTION_OFFICIAL_KEY,
          status: chosen === WRONG_QUESTION_OFFICIAL_KEY ? "RIGHT" : "WRONG",
        });
      }

      candidates.push({
        id,
        rollNumber,
        candidateName,
        dobIso,
        examDateIso: shift.examDateIso,
        examTime: shift.examTime,
        shiftKey: shift.shiftKey,
        venue: VENUES[Math.floor(rng() * VENUES.length)]!,
        verticalCategory,
        horizontalCategory,
        gender,
        regionCode: REGIONS[Math.floor(rng() * REGIONS.length)]!,
        paperLanguage: rng() < 0.65 ? LANGUAGES[0]! : LANGUAGES[1]!,
        isQuarantined: false,
        isVerified: true,
        rawScore: scored.rawScore,
        bonusMarks: formatExactCpo2025Score(0, 0, scored.bonus),
        accuracyPct: scored.accuracyPct,
        attemptedCount: scored.attempted,
        unattemptedCount: scored.unattempted,
        rightCount: scored.right,
        wrongCount: scored.wrong,
        subjectBreakdown: scored.subjectBreakdown,
        sampleTag,
        responses,
      });
    }
  }

  // Inject 1 quarantined tampered submission (impossible high spike -> MUST be excluded from all stats)
  const qShift = CPO_2025_PROFILE.shifts[0]!;
  candidates.push({
    id: deterministicUuid(`cpo2025:${cohortSize}:quarantined-tamper`),
    rollNumber: "220525999999",
    candidateName: "TAMPERED LAB RECORD",
    dobIso: "2000-01-01T00:00:00.000Z",
    examDateIso: qShift.examDateIso,
    examTime: qShift.examTime,
    shiftKey: qShift.shiftKey,
    venue: VENUES[0],
    verticalCategory: "UR",
    horizontalCategory: "NONE",
    gender: "MALE",
    regionCode: "DL",
    paperLanguage: "EN",
    isQuarantined: true,
    isVerified: false,
    rawScore: "199.00000",
    bonusMarks: "0.00000",
    accuracyPct: "100.00000",
    attemptedCount: 199,
    unattemptedCount: 1,
    rightCount: 199,
    wrongCount: 0,
    subjectBreakdown: [
      {
        subject: "Subject-1",
        right: 50,
        wrong: 0,
        unattempted: 0,
        bonus: 0,
        dropped: 0,
        attempted: 50,
        marks: "50.00000",
        subjectRank: null,
      },
      {
        subject: "Subject-2",
        right: 49,
        wrong: 0,
        unattempted: 1,
        bonus: 0,
        dropped: 0,
        attempted: 49,
        marks: "49.00000",
        subjectRank: null,
      },
      {
        subject: "Subject-3",
        right: 50,
        wrong: 0,
        unattempted: 0,
        bonus: 0,
        dropped: 0,
        attempted: 50,
        marks: "50.00000",
        subjectRank: null,
      },
      {
        subject: "Subject-4",
        right: 50,
        wrong: 0,
        unattempted: 0,
        bonus: 0,
        dropped: 0,
        attempted: 50,
        marks: "50.00000",
        subjectRank: null,
      },
    ],
    sampleTag: "QUARANTINED_TAMPER",
    responses: [],
  });

  return {
    candidates,
    quarantinedCount: 1,
    tiedPairRawScore: tiedScoreRef?.rawScore ?? "0.00000",
  };
}
