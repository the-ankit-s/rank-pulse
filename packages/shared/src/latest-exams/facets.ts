import type { LatestExamQualification } from "./enums";
import { parseNumericAge } from "./formatting";
import type {
  LatestExamAge,
  LatestExamExtraTable,
  LatestExamFeeItem,
  LatestExamVacancyRow,
} from "./schemas";

export interface LatestExamExtractedFacets {
  qualifications: LatestExamQualification[];
  minAgeYears: number | null;
  maxAgeYears: number | null;
  feeGeneralInr: number | null;
  hasZeroFee: boolean;
  femaleExempt: boolean;
  stateTags: string[];
}

const STATE_PATTERNS: Array<{ code: string; re: RegExp }> = [
  {
    code: "UP",
    re: /\b(?:uttar\s*pradesh|uppsc|upsssc|upessc|upsrtc|allahabad|lucknow|agra|mathura|firozabad|mainpuri|unnao)\b|\bup\s+(?:police|basic|special|tgt|pgt|si|constable|home|board)/i,
  },
  { code: "BR", re: /\b(?:bihar|bpsc|bssc|patna)\b/i },
  { code: "MP", re: /\b(?:madhya\s*pradesh|mppsc|mpesb|bhopal)\b/i },
  { code: "RJ", re: /\b(?:rajasthan|rpsc|rsmssb|jaipur|rvunl)\b/i },
  { code: "HR", re: /\b(?:haryana|hssc|hpsc|chandigarh)\b/i },
  { code: "DL", re: /\b(?:delhi|dsssb|delhi\s*university|\bdu\b)\b/i },
  { code: "MH", re: /\b(?:maharashtra|mpsc|mumbai|pune|nagpur)\b/i },
  {
    code: "UK",
    re: /\b(?:uttarakhand|ukpsc|uksssc|haldwani|haridwar|dehradun)\b/i,
  },
  { code: "WB", re: /\b(?:west\s*bengal|wbpsc|kolkata)\b/i },
  { code: "TN", re: /\b(?:tamil\s*nadu|tnpsc|chennai|madurai)\b/i },
  { code: "KA", re: /\b(?:karnataka|kpsc|bengaluru|bangalore)\b/i },
  { code: "GJ", re: /\b(?:gujarat|gpsc|ahmedabad|gandhinagar)\b/i },
  { code: "PB", re: /\b(?:punjab|ppsc)\b/i },
  { code: "JH", re: /\b(?:jharkhand|jpsc|jssc|ranchi)\b/i },
  { code: "CG", re: /\b(?:chhattisgarh|cgpsc|raipur)\b/i },
  { code: "OD", re: /\b(?:odisha|opsc|bhubaneswar)\b/i },
  { code: "AP", re: /\b(?:andhra\s*pradesh|appsc|visakhapatnam)\b/i },
  { code: "TS", re: /\b(?:telangana|tspsc|hyderabad)\b/i },
  { code: "AS", re: /\b(?:assam|apsc|guwahati)\b/i },
  { code: "HP", re: /\b(?:himachal\s*pradesh|hppsc|shimla)\b/i },
  { code: "JK", re: /\b(?:jammu|kashmir|jkpsc|jkssb)\b/i },
];

export const LATEST_EXAM_STATE_LABELS: Record<string, string> = {
  ALL_INDIA: "All India",
  UP: "Uttar Pradesh",
  BR: "Bihar",
  MP: "Madhya Pradesh",
  RJ: "Rajasthan",
  HR: "Haryana / Chandigarh",
  DL: "Delhi",
  MH: "Maharashtra",
  UK: "Uttarakhand",
  WB: "West Bengal",
  TN: "Tamil Nadu",
  KA: "Karnataka",
  GJ: "Gujarat",
  PB: "Punjab",
  JH: "Jharkhand",
  CG: "Chhattisgarh",
  OD: "Odisha",
  AP: "Andhra Pradesh",
  TS: "Telangana",
  AS: "Assam",
  HP: "Himachal Pradesh",
  JK: "Jammu & Kashmir",
};

const NATIONAL_BOARDS = new Set([
  "SSC",
  "RRB",
  "UPSC",
  "IBPS",
  "SBI",
  "RBI",
  "LIC",
  "INSURANCE",
  "DEFENCE",
  "NTA",
  "ESIC",
  "DRDO",
  "ISRO",
]);

function parseInrAmount(raw: string): number | null {
  if (/\b(?:free|nil|exempt|no\s+fee|0\s*\/-)\b/i.test(raw)) return 0;
  const m = /(?:rs\.?|₹|inr)?\s*([\d,]{1,6})(?:\s*\/-)?/i.exec(raw);
  if (!m?.[1]) return null;
  const val = Number.parseInt(m[1].replace(/,/g, ""), 10);
  return Number.isFinite(val) && val >= 0 && val <= 25_000 ? val : null;
}

/**
 * Extracts compact indexed filter facets from a parsed exam notice (or card title when lazy).
 */
export function extractLatestExamFilterFacets(input: {
  title: string;
  examBody?: string;
  vacancyRows?: LatestExamVacancyRow[];
  applicationFees?: LatestExamFeeItem[];
  ageLimit?: LatestExamAge;
  extraTables?: LatestExamExtraTable[];
}): LatestExamExtractedFacets {
  const eligText = (input.vacancyRows ?? [])
    .map((v) => `${v.postName} ${v.eligibility.join(" ")}`)
    .join(" ");
  const qualHaystack = `${input.title} ${eligText}`.toLowerCase();

  const qualifications: LatestExamQualification[] = [];
  const pushIf = (q: LatestExamQualification, re: RegExp) => {
    if (re.test(qualHaystack)) qualifications.push(q);
  };
  pushIf("10TH", /10th|matric|high\s*school|sslc/);
  pushIf("12TH", /12th|intermediate|10\+2|higher\s*secondary/);
  pushIf("ITI", /\biti\b|ncvt|scvt|trade\s*certificate|apprentice/);
  pushIf("DIPLOMA", /diploma|polytechnic/);
  pushIf(
    "GRADUATE",
    /bachelor|graduat|degree\s+in\s+any|\bb\.a\b|\bb\.sc\b|\bb\.com\b|\bbba\b|\bbca\b/,
  );
  pushIf("ENGINEERING", /b\.?tech|\bb\.?e\b|engineering/);
  pushIf(
    "POST_GRAD",
    /master|m\.?sc|m\.?tech|\bm\.a\b|\bmba\b|\bmca\b|post\s*graduat|pg\s+degree/,
  );
  pushIf(
    "MEDICAL",
    /\bmbbs\b|\bbds\b|nursing|\bgnm\b|\banm\b|b\.?pharma|d\.?pharma|paramedical|medical\s+officer/,
  );
  pushIf(
    "TEACHING",
    /b\.?ed|d\.?el\.?ed|\bctet\b|\btet\b|special\s*educator|teacher|\btgt\b|\bpgt\b/,
  );

  const minAgeYears = parseNumericAge(input.ageLimit?.minAge);
  const maxAgeYears = parseNumericAge(input.ageLimit?.maxAge);

  const fees = input.applicationFees ?? [];
  let feeGeneralInr: number | null = null;
  let hasZeroFee = false;
  let femaleExempt = false;

  for (const f of fees) {
    const combined = `${f.label} ${f.value}`;
    if (/no\s+application\s+fee|\bfree\b|\bnil\b|\b0\s*\/-/i.test(combined)) {
      if (
        /general|\bur\b|no\s+application\s+fee|all\s+categor/i.test(f.label) ||
        /\b0\s*\/-/i.test(f.value)
      ) {
        hasZeroFee = true;
      }
    }
    if (
      /female/i.test(f.label) &&
      /\b0\s*\/-|\bfree\b|\bnil\b|exempt/i.test(f.value)
    ) {
      femaleExempt = true;
    }
    if (
      feeGeneralInr === null &&
      /general|\bur\b|all\s*categor/i.test(f.label)
    ) {
      const amt = parseInrAmount(f.value);
      if (amt !== null) {
        feeGeneralInr = amt;
        if (amt === 0) hasZeroFee = true;
      }
    }
  }

  const stateHaystack = [
    input.title,
    ...(input.extraTables ?? []).flatMap((t) =>
      t.headers.some((h) => /state/i.test(h))
        ? t.rows.map((r) => r[0] ?? "")
        : [],
    ),
  ].join(" ");

  const stateTags: string[] = [];
  for (const st of STATE_PATTERNS) {
    if (st.re.test(stateHaystack)) {
      stateTags.push(st.code);
    }
  }
  if (
    stateTags.length === 0 &&
    input.examBody &&
    NATIONAL_BOARDS.has(input.examBody.toUpperCase())
  ) {
    stateTags.push("ALL_INDIA");
  }

  return {
    qualifications,
    minAgeYears,
    maxAgeYears,
    feeGeneralInr,
    hasZeroFee,
    femaleExempt,
    stateTags: [...new Set(stateTags)].slice(0, 12),
  };
}
