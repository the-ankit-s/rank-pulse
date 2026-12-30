import {
  detectApplicationMode,
  formatExamDateRangeDisplay,
  formatReadableIsoDate,
  formatReadableNoticeDate,
  parseDateValueToIso,
  parseFlexibleEndDateIso,
  parseFlexibleNoticeDateToIso,
} from "./formatting";
import type {
  AdmitCardInfo,
  LatestExamActionLink,
  LatestExamAge,
  LatestExamDateItem,
  LatestExamFaqItem,
  LatestExamFeeItem,
  LatestExamVacancyRow,
  ResultInfo,
} from "./schemas";

const ADMIT_CARD_LABEL_RE = /admit\s*card|hall\s*ticket|call\s*letter/i;
const ADMIT_CARD_PLACEHOLDER_RE =
  /^(?:before\s+exam\.?|as\s+per\s+schedule\.?|soon|tba|notify\s+soon|available\s+soon|to\s+be\s+announced\.?|release\s+soon\.?)$/i;
const EXAM_DATE_PLACEHOLDER_RE =
  /^(?:as\s+per\s+schedule\.?|soon|tba|notify\s+soon|to\s+be\s+announced\.?|notified\s+soon\.?|will\s+be\s+(?:notified|updated|announced)\.?)$/i;

export interface ExamScheduleInfo {
  label: string;
  displayDate: string;
  isoDate: string | null;
  endIsoDate: string | null;
  hasConcreteDate: boolean;
  mainsDisplayDate: string | null;
  mainsIsoDate: string | null;
}

/**
 * Extracts Pre/Primary and optional Mains exam schedule info from `importantDates`
 * + `examDateIso`, preserving textual ranges (`"10–11 Oct 2026"`) and month-only
 * schedules (`"Dec 2026"`) so notices never falsely display `"TBA"`.
 */
export function extractExamScheduleInfo(params: {
  importantDates?: LatestExamDateItem[];
  examDateIso?: string | null;
}): ExamScheduleInfo {
  const dates = params.importantDates ?? [];
  const isExamDateLabel = (label: string) =>
    /exam\s*date|cbt\s*date|written\s*exam|prelims?\s*exam|preliminary\s*exam/i.test(
      label,
    ) && !/admit\s*card|hall\s*ticket|fee|city|result|score/i.test(label);

  const primaryRow = dates.find(
    (d) =>
      isExamDateLabel(d.label) &&
      !/\bmains?\b/i.test(d.label) &&
      d.value.trim().length > 0 &&
      !EXAM_DATE_PLACEHOLDER_RE.test(d.value.trim()),
  );
  const mainsRow = dates.find(
    (d) =>
      isExamDateLabel(d.label) &&
      /\bmains?\b/i.test(d.label) &&
      d.value.trim().length > 0 &&
      !EXAM_DATE_PLACEHOLDER_RE.test(d.value.trim()),
  );

  const mainsDisplayDate = mainsRow
    ? formatExamDateRangeDisplay(mainsRow.value)
    : null;
  const mainsIsoDate = mainsRow
    ? parseFlexibleNoticeDateToIso(mainsRow.value)
    : null;

  if (primaryRow) {
    const isPre = /\bpre\b|prelim/i.test(primaryRow.label);
    const isoDate =
      parseFlexibleNoticeDateToIso(primaryRow.value) ??
      params.examDateIso ??
      null;
    return {
      label: isPre || mainsRow ? "Pre Exam" : "Exam Date",
      displayDate: formatExamDateRangeDisplay(primaryRow.value),
      isoDate,
      endIsoDate: parseFlexibleEndDateIso(primaryRow.value) ?? isoDate,
      hasConcreteDate: true,
      mainsDisplayDate,
      mainsIsoDate,
    };
  }

  if (mainsRow) {
    return {
      label: "Mains Exam",
      displayDate: mainsDisplayDate ?? "TBA",
      isoDate: mainsIsoDate,
      endIsoDate: parseFlexibleEndDateIso(mainsRow.value) ?? mainsIsoDate,
      hasConcreteDate: true,
      mainsDisplayDate: null,
      mainsIsoDate: null,
    };
  }

  if (params.examDateIso) {
    return {
      label: "Exam Date",
      displayDate: formatReadableNoticeDate(params.examDateIso),
      isoDate: params.examDateIso,
      endIsoDate: params.examDateIso,
      hasConcreteDate: true,
      mainsDisplayDate: null,
      mainsIsoDate: null,
    };
  }

  return {
    label: "Exam Date",
    displayDate: "TBA",
    isoDate: null,
    endIsoDate: null,
    hasConcreteDate: false,
    mainsDisplayDate: null,
    mainsIsoDate: null,
  };
}

/**
 * Extracts normalized Result / Score Card status from `officialLinks` + `importantDates`.
 */
export function extractResultInfo(params: {
  importantDates?: LatestExamDateItem[];
  officialLinks?: LatestExamActionLink[];
}): ResultInfo {
  const dates = params.importantDates ?? [];
  const links = params.officialLinks ?? [];

  const scoreLink = links.find(
    (l) =>
      Boolean(l.url) &&
      (l.kind === "SCORE_CARD" || /score\s*card/i.test(l.label)),
  );
  const resultLink = links.find(
    (l) =>
      Boolean(l.url) && (l.kind === "RESULT" || /\bresult\b/i.test(l.label)),
  );
  const scoreDateRow = dates.find((d) => /score\s*card/i.test(d.label));
  const resultDateRow = dates.find((d) => /\bresult\b/i.test(d.label));

  const chosenDateRow = scoreDateRow ?? resultDateRow;
  const rawValue = chosenDateRow?.value?.trim().replace(/\s*\.+\s*$/, "") ?? "";
  const isoDate = rawValue ? parseFlexibleNoticeDateToIso(rawValue) : null;
  const displayDate = isoDate ? formatReadableNoticeDate(isoDate) : null;
  const liveLink = scoreLink ?? resultLink;
  const label: "Score Card" | "Result" =
    scoreLink || (scoreDateRow && isoDate) ? "Score Card" : "Result";

  if (liveLink?.url) {
    return {
      status: "LIVE_LINK",
      label,
      displayDate,
      isoDate,
      rawText: rawValue || liveLink.label,
      url: liveLink.url,
      host: liveLink.host ?? null,
    };
  }
  if (!chosenDateRow) {
    return {
      status: "NONE",
      label,
      displayDate: null,
      isoDate: null,
      rawText: null,
      url: null,
      host: null,
    };
  }
  if (isoDate) {
    return {
      status: "DATED",
      label,
      displayDate,
      isoDate,
      rawText: rawValue,
      url: null,
      host: null,
    };
  }
  if (!rawValue || ADMIT_CARD_PLACEHOLDER_RE.test(rawValue)) {
    return {
      status: "PLACEHOLDER",
      label,
      displayDate: null,
      isoDate: null,
      rawText: rawValue || "Soon",
      url: null,
      host: null,
    };
  }
  return {
    status: "NONE",
    label,
    displayDate: null,
    isoDate: null,
    rawText: null,
    url: null,
    host: null,
  };
}

/**
 * Extracts normalized Admit Card status from `officialLinks` + `importantDates`.
 * Prefers the latest stage (`Mains` > `Pre` / latest dated row) when multiple
 * admit cards exist, and keeps generic placeholders calm inside the timeline.
 */
export function extractAdmitCardInfo(params: {
  importantDates?: LatestExamDateItem[];
  officialLinks?: LatestExamActionLink[];
}): AdmitCardInfo {
  const dates = params.importantDates ?? [];
  const links = params.officialLinks ?? [];

  const liveLinks = links.filter(
    (l) =>
      Boolean(l.url) &&
      (l.kind === "ADMIT_CARD" || ADMIT_CARD_LABEL_RE.test(l.label)),
  );
  const liveLink =
    liveLinks.find((l) => /\bmains?\b/i.test(l.label)) ?? liveLinks[0];

  const matchingDateRows = dates.filter((d) =>
    ADMIT_CARD_LABEL_RE.test(d.label),
  );
  const datedRows = matchingDateRows
    .map((row) => ({
      row,
      isoDate: parseDateValueToIso(row.value.trim()),
    }))
    .filter((x): x is { row: LatestExamDateItem; isoDate: string } =>
      Boolean(x.isoDate),
    );
  const latestDated =
    datedRows.find((x) => /\bmains?\b/i.test(x.row.label)) ??
    datedRows.sort((a, b) => b.isoDate.localeCompare(a.isoDate))[0];

  const dateRow = latestDated?.row ?? matchingDateRows[0];
  const rawValue = dateRow?.value?.trim().replace(/\s*\.+\s*$/, "") ?? "";
  const isoDate =
    latestDated?.isoDate ?? (rawValue ? parseDateValueToIso(rawValue) : null);
  const displayDate = isoDate ? formatReadableNoticeDate(isoDate) : null;

  if (liveLink?.url) {
    return {
      status: "LIVE_LINK",
      displayDate,
      isoDate,
      rawText: rawValue || liveLink.label,
      url: liveLink.url,
      host: liveLink.host ?? null,
    };
  }
  if (!dateRow) {
    return {
      status: "NONE",
      displayDate: null,
      isoDate: null,
      rawText: null,
      url: null,
      host: null,
    };
  }
  if (isoDate) {
    return {
      status: "DATED",
      displayDate,
      isoDate,
      rawText: rawValue,
      url: null,
      host: null,
    };
  }
  if (!rawValue || ADMIT_CARD_PLACEHOLDER_RE.test(rawValue)) {
    return {
      status: "PLACEHOLDER",
      displayDate: null,
      isoDate: null,
      rawText: rawValue || "Soon",
      url: null,
      host: null,
    };
  }
  return {
    status: "RELATIVE",
    displayDate: null,
    isoDate: null,
    rawText: rawValue,
    url: null,
    host: null,
  };
}

export function formatAdmitCardDateValue(raw: string): string {
  const cleaned = raw.trim().replace(/\s*\.+\s*$/, "");
  if (!cleaned) return "Soon (will be updated)";
  if (/^before\s+exam$/i.test(cleaned)) return "Before Exam (soon)";
  if (/^as\s+per\s+schedule$/i.test(cleaned)) return "As per schedule (soon)";
  return formatReadableNoticeDate(cleaned);
}

/**
 * Generates clean, factual FAQs strictly from extracted recruitment metadata
 * without copying any third-party aggregator text.
 */
export function generateFactualExamFaqs(input: {
  title: string;
  rawTitle?: string | null;
  shortSummary?: string | null;
  applicationBeginAt?: string | null;
  lastDateApply?: string | null;
  examDateIso?: string | null;
  totalVacancies?: number | null;
  importantDates?: LatestExamDateItem[];
  applicationFees?: LatestExamFeeItem[];
  ageLimit?: LatestExamAge;
  vacancyRows?: LatestExamVacancyRow[];
  officialLinks?: LatestExamActionLink[];
}): LatestExamFaqItem[] {
  const faqs: LatestExamFaqItem[] = [];
  const mode = detectApplicationMode(input);
  const isOffline = mode === "OFFLINE";
  const startLabel = formatReadableIsoDate(input.applicationBeginAt);
  const lastLabel = formatReadableIsoDate(input.lastDateApply);

  if (startLabel) {
    faqs.push({
      question: isOffline
        ? `When does the offline application process start for ${input.title}?`
        : `When does the online application process start for ${input.title}?`,
      answer: isOffline
        ? `Offline applications open on ${startLabel}${lastLabel ? ` and must reach the office by ${lastLabel}` : ""}.`
        : `Online applications begin on ${startLabel}${lastLabel ? ` and stay open until ${lastLabel}` : ""}.`,
    });
  }
  if (lastLabel) {
    faqs.push({
      question: `What is the last date to apply for ${input.title}?`,
      answer: isOffline
        ? `The last date for offline / hard-copy submission is ${lastLabel}. Send your completed application ahead of the closing time.`
        : `The last date to submit the application form is ${lastLabel}. Candidates should finish submission ahead of the closing deadline to avoid last-minute portal traffic.`,
    });
  }

  const schedule = extractExamScheduleInfo({
    importantDates: input.importantDates,
    examDateIso: input.examDateIso,
  });
  const resultInfo = extractResultInfo({
    importantDates: input.importantDates,
    officialLinks: input.officialLinks,
  });
  const examDateItem = input.importantDates?.find((d) =>
    /exam\s*date|cbt\s*date|written\s*exam/i.test(d.label),
  );
  const examAnswer = schedule.hasConcreteDate
    ? `${schedule.label} is scheduled for ${schedule.displayDate}${
        schedule.mainsDisplayDate
          ? `, and the Mains Exam is listed as ${schedule.mainsDisplayDate}`
          : ""
      }.${
        resultInfo.status === "LIVE_LINK" || resultInfo.status === "DATED"
          ? ` ${resultInfo.label}${resultInfo.displayDate ? ` was released on ${resultInfo.displayDate}` : " is now available"}.`
          : " Verify shift timing and venue details on the official portal."
      }`
    : examDateItem?.value
      ? `The official notice lists the exam date as "${examDateItem.value}". Check back here for updates once the board publishes the schedule.`
      : "The exam date has not been announced yet. Check the official board portal or this notice for updates.";
  faqs.push({
    question: `What is the exam date for ${input.title}?`,
    answer: examAnswer,
  });

  if (input.totalVacancies && input.totalVacancies > 0) {
    faqs.push({
      question: `How many total vacancies are announced in ${input.title}?`,
      answer: `A total of ${input.totalVacancies.toLocaleString("en-IN")} ${input.totalVacancies === 1 ? "post has" : "posts have"} been announced in this recruitment notice.`,
    });
  }

  if (input.ageLimit?.minAge || input.ageLimit?.maxAge) {
    const parts: string[] = [];
    if (input.ageLimit.minAge) {
      parts.push(`Minimum age: ${input.ageLimit.minAge}`);
    }
    if (input.ageLimit.maxAge) {
      parts.push(`Maximum age: ${input.ageLimit.maxAge}`);
    }
    faqs.push({
      question: `What is the age limit for ${input.title}?`,
      answer: `${parts.join(". ")}${input.ageLimit.asOnDate ? ` (calculated as on ${input.ageLimit.asOnDate})` : ""}. Category-wise age relaxation applies as per official recruitment rules.`,
    });
  }

  const feeLine = (input.applicationFees ?? [])
    .filter((f) => f.label && f.value)
    .slice(0, 4)
    .map((f) => `${f.label}: ${f.value}`)
    .join("; ");
  if (feeLine) {
    faqs.push({
      question: `What is the application fee for ${input.title}?`,
      answer: `${feeLine}. Always confirm fee exemptions and accepted payment modes inside the official notification PDF.`,
    });
  }

  const notifLink = input.officialLinks?.find((l) => l.kind === "NOTIFICATION");
  const websiteLink = input.officialLinks?.find((l) => l.kind === "WEBSITE");
  faqs.push({
    question: `Where can I read the official notification for ${input.title}?`,
    answer: notifLink?.url
      ? `You can open the official notification directly from Official Links on this page (${notifLink.host ?? "official portal"}).`
      : websiteLink?.url
        ? `Check the official website (${websiteLink.host ?? websiteLink.url}) listed in Official Links for the full advertisement.`
        : "Use the official links listed on this page to verify the full advertisement and syllabus before applying.",
  });

  return faqs.slice(0, 7);
}
