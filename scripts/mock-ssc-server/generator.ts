import { createHash, randomBytes } from "node:crypto";

export const SSC_PARTS = [1, 2, 3, 4] as const;
export type SscPartNumber = (typeof SSC_PARTS)[number];

export interface PartMeta {
  part: SscPartNumber;
  label: string;
  subjectName: string;
  htmlFile: string;
  assetsDir: string;
  urlFile: string;
  firstQuestionNo: number;
  questionCount: number;
}

export const SSC_PART_META: Record<SscPartNumber, PartMeta> = {
  1: {
    part: 1,
    label: "PART-A",
    subjectName: "General Intelligence and Reasoning",
    htmlFile: "ViewCandResponse.htm",
    assetsDir: "ViewCandResponse_files",
    urlFile: "ViewCandResponse.aspx",
    firstQuestionNo: 1,
    questionCount: 25,
  },
  2: {
    part: 2,
    label: "PART-B",
    subjectName: "General Knowledge and General Awareness",
    htmlFile: "ViewCandResponse2.htm",
    assetsDir: "ViewCandResponse2_files",
    urlFile: "ViewCandResponse2.aspx",
    firstQuestionNo: 26,
    questionCount: 25,
  },
  3: {
    part: 3,
    label: "PART-C",
    subjectName: "Quantitative Aptitude",
    htmlFile: "ViewCandResponse3.htm",
    assetsDir: "ViewCandResponse3_files",
    urlFile: "ViewCandResponse3.aspx",
    firstQuestionNo: 51,
    questionCount: 25,
  },
  4: {
    part: 4,
    label: "PART-D",
    subjectName: "English Comprehension",
    htmlFile: "ViewCandResponse4.htm",
    assetsDir: "ViewCandResponse4_files",
    urlFile: "ViewCandResponse4.aspx",
    firstQuestionNo: 76,
    questionCount: 25,
  },
};

export type QuestionOutcome = "RIGHT" | "WRONG" | "UNATTEMPTED";

export interface GeneratedQuestionResult {
  questionNo: number;
  officialOption: 1 | 2 | 3 | 4;
  chosenOption: 1 | 2 | 3 | 4 | null;
  status: QuestionOutcome;
}

export interface GeneratedStudentProfile {
  enckey: string;
  rollNumber: string;
  candidateName: string;
  examLevel: string;
  testDate: string;
  testTimeAndShift: string;
  centreName: string;
}

export interface GeneratedPartSummary {
  part: SscPartNumber;
  label: string;
  subjectName: string;
  right: number;
  wrong: number;
  unattempted: number;
  rawScore: string;
  questions: GeneratedQuestionResult[];
}

export interface GeneratedSheetPayload {
  profile: GeneratedStudentProfile;
  part: GeneratedPartSummary;
  overall: {
    right: number;
    wrong: number;
    unattempted: number;
    totalQuestions: number;
    rawScore: string;
    markingScheme: { rightMarks: string; wrongMarks: string };
  };
}

const FIRST_NAMES = [
  "Aarav",
  "Vivaan",
  "Aditya",
  "Vihaan",
  "Arjun",
  "Sai",
  "Reyansh",
  "Ayaan",
  "Krishna",
  "Ishaan",
  "Ananya",
  "Diya",
  "Saanvi",
  "Aadhya",
  "Pari",
  "Kavya",
  "Meera",
  "Riya",
  "Priya",
  "Neha",
  "Rohan",
  "Karan",
  "Siddharth",
  "Harsh",
  "Nikhil",
  "Pooja",
  "Sneha",
  "Anjali",
  "Tanvi",
  "Shruti",
] as const;

const LAST_NAMES = [
  "Sharma",
  "Verma",
  "Patel",
  "Singh",
  "Kumar",
  "Gupta",
  "Yadav",
  "Joshi",
  "Nair",
  "Reddy",
  "Iyer",
  "Mehta",
  "Chauhan",
  "Tiwari",
  "Pandey",
  "Mishra",
  "Dubey",
  "Sinha",
  "Das",
  "Bose",
  "Rao",
  "Kulkarni",
  "Deshmukh",
  "Thakur",
  "Rawat",
] as const;

const TEST_DATES = [
  "09 Nov 2026",
  "10 Nov 2026",
  "11 Nov 2026",
  "12 Nov 2026",
  "13 Nov 2026",
] as const;

const SHIFTS = [
  "09:00 AM (Shift-1)",
  "01:30 PM (Shift-2)",
  "05:00 PM (Shift-3)",
] as const;

const CENTRES = [
  "iON Digital Zone IDZ Sector 62, Noida, Uttar Pradesh",
  "TCS Digital Assessment Centre, Salt Lake, Kolkata, West Bengal",
  "Digialm Assessment Hub, Whitefield, Bengaluru, Karnataka",
  "Patel Engineering Digital Zone, Ahmedabad, Gujarat",
  "Sarojini Digital Exam Centre, Alambagh, Lucknow, Uttar Pradesh",
  "Eduquity Test Centre, Kankarbagh, Patna, Bihar",
  "National Assessment Centre, Sitapura, Jaipur, Rajasthan",
  "Shree Sai Digital Zone, Hinjewadi, Pune, Maharashtra",
  "Global IT Park Exam Centre, Secunderabad, Telangana",
  "Apex Digital Assessment Centre, Bhopal, Madhya Pradesh",
] as const;

const EXAM_LEVEL =
  "Sub-Inspector in Delhi Police and Central Armed Police Forces Examination, 2026";

/** SHA-256 -> 32-bit unsigned seed for Mulberry32 PRNG (strictly deterministic). */
function seedFromString(input: string): number {
  const digest = createHash("sha256").update(input, "utf8").digest();
  return digest.readUInt32BE(0);
}

/** Deterministic Mulberry32 PRNG returning floats in [0, 1). */
function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(rng: () => number, items: readonly T[]): T {
  const idx = Math.floor(rng() * items.length);
  return items[Math.min(idx, items.length - 1)] as T;
}

/** Exact fixed-point quarter-mark scoring (+1.00000 right, -0.25000 wrong) without float drift. */
function formatCpoScore(right: number, wrong: number): string {
  const quarterUnits = right * 4 - wrong; // in 0.25 increments
  const scaled = BigInt(quarterUnits) * 25_000n; // 10^5 scale
  const negative = scaled < 0n;
  const abs = negative ? -scaled : scaled;
  const intPart = abs / 100_000n;
  const fracPart = (abs % 100_000n).toString().padStart(5, "0");
  return `${negative ? "-" : ""}${intPart.toString()}.${fracPart}`;
}

export function normalizeEncKey(raw: string | null | undefined): string {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return "1NkhnqSVJ4Pzudrwqas";
  return trimmed.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64) || "default";
}

export function generateRandomEncKey(): string {
  // Base64url string matching official 19-char cbexams EncKey aesthetic
  return randomBytes(15).toString("base64url").slice(0, 19);
}

export function generateStudentProfile(
  rawEncKey: string,
): GeneratedStudentProfile {
  const enckey = normalizeEncKey(rawEncKey);
  const rng = mulberry32(seedFromString(`ssc-cpo-2026:profile:${enckey}`));

  const prefix = 2201 + Math.floor(rng() * 79);
  const suffix = 10000000 + Math.floor(rng() * 89999999);
  const rollNumber = `${prefix}${suffix}`;
  const candidateName =
    `${pick(rng, FIRST_NAMES)} ${pick(rng, LAST_NAMES)}`.toUpperCase();
  const testDate = pick(rng, TEST_DATES);
  const testTimeAndShift = pick(rng, SHIFTS);
  const centreName = pick(rng, CENTRES);

  return {
    enckey,
    rollNumber,
    candidateName,
    examLevel: EXAM_LEVEL,
    testDate,
    testTimeAndShift,
    centreName,
  };
}

export function generatePartAnswers(
  rawEncKey: string,
  part: SscPartNumber,
): GeneratedPartSummary {
  const enckey = normalizeEncKey(rawEncKey);
  const meta = SSC_PART_META[part];
  const rng = mulberry32(seedFromString(`ssc-cpo-2026:part-${part}:${enckey}`));

  // Deterministic per-candidate skill profile so realistic scores vary widely (e.g. 50%..92% accuracy)
  const profileRng = mulberry32(seedFromString(`ssc-cpo-2026:skill:${enckey}`));
  const attemptRate = 0.65 + profileRng() * 0.3; // 65%..95% attempted
  const accuracyRate = 0.45 + profileRng() * 0.45; // 45%..90% accuracy on attempted

  const questions: GeneratedQuestionResult[] = [];
  let right = 0;
  let wrong = 0;
  let unattempted = 0;

  for (let i = 0; i < meta.questionCount; i++) {
    const questionNo = meta.firstQuestionNo + i;
    const officialOption = (1 + Math.floor(rng() * 4)) as 1 | 2 | 3 | 4;
    const attempted = rng() < attemptRate;

    if (!attempted) {
      unattempted++;
      questions.push({
        questionNo,
        officialOption,
        chosenOption: null,
        status: "UNATTEMPTED",
      });
      continue;
    }

    const isCorrect = rng() < accuracyRate;
    if (isCorrect) {
      right++;
      questions.push({
        questionNo,
        officialOption,
        chosenOption: officialOption,
        status: "RIGHT",
      });
    } else {
      const wrongChoices = ([1, 2, 3, 4] as const).filter(
        (opt) => opt !== officialOption,
      );
      const chosenOption = pick(rng, wrongChoices);
      wrong++;
      questions.push({
        questionNo,
        officialOption,
        chosenOption,
        status: "WRONG",
      });
    }
  }

  return {
    part,
    label: meta.label,
    subjectName: meta.subjectName,
    right,
    wrong,
    unattempted,
    rawScore: formatCpoScore(right, wrong),
    questions,
  };
}

export function generateSheetPayload(
  rawEncKey: string,
  part: SscPartNumber,
): GeneratedSheetPayload {
  const profile = generateStudentProfile(rawEncKey);
  const allParts = SSC_PARTS.map((p) => generatePartAnswers(profile.enckey, p));
  const selectedPart = allParts[part - 1] as GeneratedPartSummary;

  const totalRight = allParts.reduce((acc, p) => acc + p.right, 0);
  const totalWrong = allParts.reduce((acc, p) => acc + p.wrong, 0);
  const totalUnattempted = allParts.reduce((acc, p) => acc + p.unattempted, 0);

  return {
    profile,
    part: selectedPart,
    overall: {
      right: totalRight,
      wrong: totalWrong,
      unattempted: totalUnattempted,
      totalQuestions: totalRight + totalWrong + totalUnattempted,
      rawScore: formatCpoScore(totalRight, totalWrong),
      markingScheme: { rightMarks: "1.00000", wrongMarks: "-0.25000" },
    },
  };
}
