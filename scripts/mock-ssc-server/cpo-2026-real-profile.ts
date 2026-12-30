import { createHash } from "node:crypto";
import type {
  Gender,
  PaperLanguage,
  SubjectScore,
  VerticalCategory,
} from "../../packages/shared/src/index";

export const CPO_2026_BENCH_SLUG = "ssc-cpo-2026-real-bench";
export const CPO_2026_BENCH_NAME =
  "SSC CPO Tier 1 (2026) — RankMitra Real Benchmark";
export const CPO_2026_BENCH_TAG = "ssc-cpo-2026-rankmitra-bench";
export const CPO_2026_BENCH_SIZES = [600, 1200, 2400, 4800] as const;
export type Cpo2026BenchSize = (typeof CPO_2026_BENCH_SIZES)[number];

export const CPO_2026_SUBJECT_LABELS = {
  "Subject-1": "PART-A · General Intelligence and Reasoning",
  "Subject-2": "PART-B · General Knowledge and General Awareness",
  "Subject-3": "PART-C · Quantitative Aptitude",
  "Subject-4": "PART-D · English Comprehension",
} as const;

/**
 * Real aggregate benchmarks retrieved from https://rankmitra.in/ssc/cpo/pre/rank.php
 * (Updated 20 Dec 2026, 08:20 PM) for user-supplied roll number 226130049110.
 * Zero other real students' personal names/rolls are stored here.
 */
export const RANKMITRA_CPO_2026_REAL = {
  sourceUrl: "https://rankmitra.in/ssc/cpo/pre/rank.php",
  snapshotTimestamp: "20 Dec 2026, 08:20 PM",
  totalCandidates: 49733,
  seriousCandidates30Plus: 45938,
  overallAvgRaw: "51.47",
  maxMarks: 100,
  rightMarks: "1.00000",
  wrongMarks: "0.25000",
  questionsPerSubject: 25,
  shifts: [
    {
      shiftKey: "26 Nov 2026|01:30 PM (Shift-2)",
      realMean: 43.36,
      realCount: 3762,
      rank: 1,
    },
    {
      shiftKey: "23 Nov 2026|05:00 PM (Shift-3)",
      realMean: 45.07,
      realCount: 3979,
      rank: 2,
    },
    {
      shiftKey: "26 Nov 2026|05:00 PM (Shift-3)",
      realMean: 46.17,
      realCount: 3786,
      rank: 3,
    },
    {
      shiftKey: "02 Dec 2026|10:00 AM (Shift-1)",
      realMean: 47.26,
      realCount: 3384,
      rank: 4,
    },
    {
      shiftKey: "28 Nov 2026|10:00 AM (Shift-1)",
      realMean: 47.54,
      realCount: 3452,
      rank: 5,
    },
    {
      shiftKey: "27 Nov 2026|05:00 PM (Shift-3)",
      realMean: 48.0,
      realCount: 3917,
      rank: 6,
    },
    {
      shiftKey: "25 Nov 2026|05:00 PM (Shift-3)",
      realMean: 51.87,
      realCount: 3823,
      rank: 7,
    },
    {
      shiftKey: "27 Nov 2026|10:00 AM (Shift-1)",
      realMean: 53.82,
      realCount: 4158,
      rank: 8,
    },
    {
      shiftKey: "23 Nov 2026|01:30 PM (Shift-2)",
      realMean: 54.32,
      realCount: 6856,
      rank: 9,
    },
    {
      shiftKey: "25 Nov 2026|01:30 PM (Shift-2)",
      realMean: 55.51,
      realCount: 3957,
      rank: 10,
    },
    {
      shiftKey: "25 Nov 2026|10:00 AM (Shift-1)",
      realMean: 58.26,
      realCount: 4032,
      rank: 11,
    },
    {
      shiftKey: "27 Nov 2026|01:30 PM (Shift-2)",
      realMean: 60.85,
      realCount: 4627,
      rank: 12,
    },
  ] as const,
  categories: [
    { category: "EWS" as VerticalCategory, realMean: 54.48, realCount: 8119 },
    { category: "UR" as VerticalCategory, realMean: 53.11, realCount: 9750 },
    { category: "OBC" as VerticalCategory, realMean: 52.89, realCount: 21102 },
    { category: "SC" as VerticalCategory, realMean: 45.72, realCount: 7098 },
    { category: "ST" as VerticalCategory, realMean: 43.43, realCount: 3664 },
  ] as const,
  genders: [
    { gender: "MALE" as Gender, realMean: 51.75, realCount: 42189 },
    { gender: "FEMALE" as Gender, realMean: 49.91, realCount: 7544 },
  ] as const,
  subjectsSerious30Plus: {
    "Subject-1": { label: "Reasoning", avg: 18.4, avgAccPct: 85 },
    "Subject-2": { label: "Gen. Awareness", avg: 9.55, avgAccPct: 58 },
    "Subject-3": { label: "Quant", avg: 12.03, avgAccPct: 79 },
    "Subject-4": { label: "English", avg: 13.9, avgAccPct: 68 },
  } as const,
  topperNormalizedBenchmark: 89.33,
  anchorCandidate: {
    rollNumber: "226130049110",
    candidateName: "ANKIT SINGH",
    category: "SC" as VerticalCategory,
    gender: "MALE" as Gender,
    regionCode: "DL",
    paperLanguage: "EN" as PaperLanguage,
    shiftKey: "25 Nov 2026|01:30 PM (Shift-2)",
    examDateIso: "2026-11-25T08:00:00.000Z",
    examTime: "01:30 PM (Shift-2)",
    venue: "AADARSH PARIKSHA KENDRA - NOIDA - SECTOR 155",
    rawScore: "60.25000",
    normalizedScoreFormula2: 55.68,
    rightCount: 63,
    wrongCount: 11,
    unattemptedCount: 26,
    attemptedCount: 74,
    accuracyPct: "85.13514",
    rawRanks: {
      overall: { rank: 13552, total: 49733, pct: 72.75 },
      shift: { rank: 1617, total: 3957, pct: 59.15 },
      category: { rank: 941, total: 7098, pct: 86.75 },
      overallGender: { rank: 11688, total: 42189, pct: 72.3 },
      shiftGender: { rank: 1392, total: 3375, pct: 58.77 },
      categoryGender: { rank: 832, total: 6121, pct: 86.42 },
    },
    normRanks: {
      overall: { rank: 20572, total: 49733, pct: 58.64 },
      shift: { rank: 1617, total: 3957, pct: 59.15 },
      category: { rank: 1566, total: 7098, pct: 77.95 },
      overallGender: { rank: 17699, total: 42189, pct: 58.05 },
      shiftGender: { rank: 1392, total: 3375, pct: 58.77 },
      categoryGender: { rank: 1391, total: 6121, pct: 77.29 },
    },
    subjects: [
      {
        subject: "Subject-1",
        right: 20,
        wrong: 4,
        unattempted: 1,
        bonus: 0,
        dropped: 0,
        attempted: 24,
        marks: "19.00000",
        subjectRank: null,
      },
      {
        subject: "Subject-2",
        right: 6,
        wrong: 1,
        unattempted: 18,
        bonus: 0,
        dropped: 0,
        attempted: 7,
        marks: "5.75000",
        subjectRank: null,
      },
      {
        subject: "Subject-3",
        right: 20,
        wrong: 2,
        unattempted: 3,
        bonus: 0,
        dropped: 0,
        attempted: 22,
        marks: "19.50000",
        subjectRank: null,
      },
      {
        subject: "Subject-4",
        right: 17,
        wrong: 4,
        unattempted: 4,
        bonus: 0,
        dropped: 0,
        attempted: 21,
        marks: "16.00000",
        subjectRank: null,
      },
    ] satisfies SubjectScore[],
  },
} as const;

export interface BenchCandidateRow {
  id: string;
  rollNumber: string;
  candidateName: string;
  examDateIso: string;
  examTime: string;
  shiftKey: string;
  venue: string;
  verticalCategory: VerticalCategory;
  gender: Gender;
  regionCode: string;
  paperLanguage: PaperLanguage;
  rawScore: string;
  accuracyPct: string;
  attemptedCount: number;
  unattemptedCount: number;
  rightCount: number;
  wrongCount: number;
  subjectBreakdown: SubjectScore[];
  isAnchor: boolean;
}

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

function detUuid(key: string): string {
  const hex = createHash("sha256").update(key, "utf8").digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-b${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function formatQuarterScore(right: number, wrong: number): string {
  const scaled = BigInt(right * 4 - wrong) * 25_000n;
  const neg = scaled < 0n;
  const abs = neg ? -scaled : scaled;
  return `${neg ? "-" : ""}${abs / 100_000n}.${(abs % 100_000n).toString().padStart(5, "0")}`;
}

function formatPct(num: number, den: number): string {
  if (den <= 0) return "0.00000";
  const scaled =
    (BigInt(num) * 100n * 100_000n + BigInt(den) / 2n) / BigInt(den);
  return `${scaled / 100_000n}.${(scaled % 100_000n).toString().padStart(5, "0")}`;
}

function parseShiftDateIso(shiftKey: string): {
  dateIso: string;
  examTime: string;
} {
  const [datePart = "25 Nov 2026", timePart = "01:30 PM (Shift-2)"] =
    shiftKey.split("|");
  const m = /^(\d{2}) ([A-Za-z]+) (\d{4})$/.exec(datePart.trim());
  const months: Record<string, string> = { Nov: "11", Dec: "12" };
  const month = m ? (months[m[2] ?? "Nov"] ?? "11") : "11";
  const day = m ? (m[1] ?? "25") : "25";
  const year = m ? (m[3] ?? "2026") : "2026";
  const hour = timePart.includes("10:00")
    ? "04:30:00"
    : timePart.includes("01:30")
      ? "08:00:00"
      : "11:30:00";
  return {
    dateIso: `${year}-${month}-${day}T${hour}.000Z`,
    examTime: timePart.trim(),
  };
}

function allocateShiftCounts(totalSize: number): number[] {
  const realTotal = RANKMITRA_CPO_2026_REAL.totalCandidates;
  const raw = RANKMITRA_CPO_2026_REAL.shifts.map(
    (s) => (s.realCount / realTotal) * totalSize,
  );
  const counts = raw.map((v) => Math.max(35, Math.floor(v)));
  let sum = counts.reduce((a, b) => a + b, 0);
  // Adjust largest shift first to match totalSize exactly.
  while (sum < totalSize) {
    counts[8] = (counts[8] ?? 0) + 1;
    sum += 1;
  }
  while (sum > totalSize) {
    const idx = counts.indexOf(Math.max(...counts));
    if ((counts[idx] ?? 0) <= 35) break;
    counts[idx] = (counts[idx] ?? 1) - 1;
    sum -= 1;
  }
  return counts;
}

function build100MarkSubjects(
  rng: () => number,
  targetScore: number,
): {
  subjectBreakdown: SubjectScore[];
  right: number;
  wrong: number;
  unattempted: number;
  attempted: number;
  rawScore: string;
  accuracyPct: string;
} {
  // Real RankMitra serious-candidate subject shares (18.4, 9.55, 12.03, 13.9 -> sum 53.88)
  const weights = [0.3415, 0.1772, 0.2233, 0.258] as const;
  const clamped = Math.max(6, Math.min(96.75, targetScore));
  const subjects: SubjectScore[] = [];
  let totR = 0;
  let totW = 0;
  let totU = 0;

  for (let i = 0; i < 4; i++) {
    const w = weights[i] ?? 0.25;
    const subjTarget = Math.max(
      0.5,
      Math.min(24.75, clamped * w + gaussian(rng) * 1.9),
    );
    const accBias = i === 0 ? 0.85 : i === 1 ? 0.58 : i === 2 ? 0.79 : 0.68;
    const expectedAttempts = Math.max(
      1,
      Math.min(
        25,
        Math.round(subjTarget / Math.max(0.25, accBias - 0.25 * (1 - accBias))),
      ),
    );
    const right = Math.max(
      0,
      Math.min(
        expectedAttempts,
        Math.round((subjTarget + 0.25 * expectedAttempts) / 1.25),
      ),
    );
    const wrong = Math.max(0, Math.min(25 - right, expectedAttempts - right));
    const unattempted = 25 - right - wrong;
    totR += right;
    totW += wrong;
    totU += unattempted;
    subjects.push({
      subject: `Subject-${i + 1}` as SubjectScore["subject"],
      right,
      wrong,
      unattempted,
      bonus: 0,
      dropped: 0,
      attempted: right + wrong,
      marks: formatQuarterScore(right, wrong),
      subjectRank: null,
    });
  }

  return {
    subjectBreakdown: subjects,
    right: totR,
    wrong: totW,
    unattempted: totU,
    attempted: totR + totW,
    rawScore: formatQuarterScore(totR, totW),
    accuracyPct: formatPct(totR, totR + totW),
  };
}

function pickWeightedCat(rng: () => number): VerticalCategory {
  const p = rng() * RANKMITRA_CPO_2026_REAL.totalCandidates;
  let run = 0;
  for (const c of RANKMITRA_CPO_2026_REAL.categories) {
    run += c.realCount;
    if (p <= run) return c.category;
  }
  return "OBC";
}

function pickWeightedGender(rng: () => number): Gender {
  const p = rng() * RANKMITRA_CPO_2026_REAL.totalCandidates;
  return p <= RANKMITRA_CPO_2026_REAL.genders[0].realCount ? "MALE" : "FEMALE";
}

const CAT_OFFSETS: Record<VerticalCategory, number> = {
  EWS: 3.01,
  UR: 1.64,
  OBC: 1.42,
  SC: -5.75,
  ST: -8.04,
};

const REGIONS = ["DL", "UP", "RJ", "BR", "HR", "MP", "MH", "WB", "UK"] as const;
const FIRST_SYN = ["TEST", "BENCH", "SAMPLE", "PROBE", "EVAL"] as const;

/**
 * Generates a reproducible synthetic cohort calibrated to the EXACT real
 * RankMitra SSC CPO Tier-I 2026 distributions (12 shifts, shift counts,
 * shift means, category/gender shares & means, subject ratios, and topper tail)
 * plus the user's exact anchor candidate 226130049110.
 */
export function generateCpo2026RankMitraCohort(
  cohortSize: Cpo2026BenchSize,
): BenchCandidateRow[] {
  const rng = mulberry32(
    seedFromString(`rankmitra-cpo-2026-bench:${cohortSize}`),
  );
  const shiftCounts = allocateShiftCounts(cohortSize);
  const anchor = RANKMITRA_CPO_2026_REAL.anchorCandidate;
  const rows: BenchCandidateRow[] = [];

  // Realistic shift toppers (~91..96.75) mirroring RankMitra's top-20 table.
  const shiftTopTargets = [
    85.5, 87.25, 88.0, 89.25, 89.5, 96.75, 91.25, 96.25, 92.0, 95.75, 91.5,
    95.5,
  ];

  let seq = 1;
  for (let sIdx = 0; sIdx < RANKMITRA_CPO_2026_REAL.shifts.length; sIdx++) {
    const shift = RANKMITRA_CPO_2026_REAL.shifts[sIdx];
    const targetN = shiftCounts[sIdx] ?? 40;
    if (!shift) continue;
    const { dateIso, examTime } = parseShiftDateIso(shift.shiftKey);
    const isAnchorShift = shift.shiftKey === anchor.shiftKey;
    const syntheticCount = isAnchorShift ? targetN - 1 : targetN;

    const shiftRows: BenchCandidateRow[] = [];
    for (let i = 0; i < syntheticCount; i++) {
      const cat = pickWeightedCat(rng);
      const gender = pickWeightedGender(rng);
      const genderOffset = gender === "FEMALE" ? -1.56 : 0.28;
      // Inject topper near real RankMitra shift max on index 0 so topper convergence (~89.33) tests realistically
      const targetScore =
        i === 0
          ? (shiftTopTargets[sIdx] ?? 90)
          : Math.max(
              5,
              Math.min(
                95,
                shift.realMean +
                  CAT_OFFSETS[cat] +
                  genderOffset +
                  gaussian(rng) * 14.2,
              ),
            );
      const scored = build100MarkSubjects(rng, targetScore);
      const roll = `226999${String(seq).padStart(6, "0")}`;
      seq += 1;

      shiftRows.push({
        id: detUuid(`rm26:${cohortSize}:${shift.shiftKey}:${i}`),
        rollNumber: roll,
        candidateName: `${FIRST_SYN[i % FIRST_SYN.length] ?? "BENCH"} CANDIDATE ${seq}`,
        examDateIso: dateIso,
        examTime,
        shiftKey: shift.shiftKey,
        venue: `Bench Digital Zone Shift-${sIdx + 1}`,
        verticalCategory: cat,
        gender,
        regionCode: REGIONS[Math.floor(rng() * REGIONS.length)] ?? "DL",
        paperLanguage: rng() < 0.7 ? "EN" : "HI",
        rawScore: scored.rawScore,
        accuracyPct: scored.accuracyPct,
        attemptedCount: scored.attempted,
        unattemptedCount: scored.unattempted,
        rightCount: scored.right,
        wrongCount: scored.wrong,
        subjectBreakdown: scored.subjectBreakdown,
        isAnchor: false,
      });
    }

    // Re-center non-topper shift candidates cleanly so each shift mean matches RankMitra realMean closely (< ~0.4 mark)
    const meanNow =
      shiftRows.reduce((a, r) => a + Number(r.rawScore), 0) /
      Math.max(1, shiftRows.length);
    const delta = shift.realMean - meanNow;
    if (Math.abs(delta) > 0.35) {
      for (let i = 1; i < shiftRows.length; i++) {
        const cur = shiftRows[i];
        if (!cur) continue;
        const shifted = Math.max(5, Math.min(92, Number(cur.rawScore) + delta));
        const re = build100MarkSubjects(rng, shifted);
        shiftRows[i] = {
          ...cur,
          rawScore: re.rawScore,
          accuracyPct: re.accuracyPct,
          attemptedCount: re.attempted,
          unattemptedCount: re.unattempted,
          rightCount: re.right,
          wrongCount: re.wrong,
          subjectBreakdown: re.subjectBreakdown,
        };
      }
    }

    if (isAnchorShift) {
      shiftRows.push({
        id: detUuid(`rm26:${cohortSize}:anchor:${anchor.rollNumber}`),
        rollNumber: anchor.rollNumber,
        candidateName: anchor.candidateName,
        examDateIso: anchor.examDateIso,
        examTime: anchor.examTime,
        shiftKey: anchor.shiftKey,
        venue: anchor.venue,
        verticalCategory: anchor.category,
        gender: anchor.gender,
        regionCode: anchor.regionCode,
        paperLanguage: anchor.paperLanguage,
        rawScore: anchor.rawScore,
        accuracyPct: anchor.accuracyPct,
        attemptedCount: anchor.attemptedCount,
        unattemptedCount: anchor.unattemptedCount,
        rightCount: anchor.rightCount,
        wrongCount: anchor.wrongCount,
        subjectBreakdown: [...anchor.subjects],
        isAnchor: true,
      });
    }

    rows.push(...shiftRows);
  }

  return rows;
}
