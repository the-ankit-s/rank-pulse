import {
  type ExpectedAttendanceRow,
  expectedAttendanceRowSchema,
  type VacancyRow,
  vacancyRowSchema,
} from "@repo/shared";
import { splitCsvLine } from "../final-key/key-import-utils";

export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  let str = String(value);
  // Mitigate spreadsheet formula injection (CWE-1236)
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function attendanceToCsv(rows: ExpectedAttendanceRow[]): string {
  const header = "shiftKey,verticalCategory,expectedCount";
  const body = rows.map((r) =>
    [r.shiftKey, r.verticalCategory, r.expectedCount]
      .map(escapeCsvCell)
      .join(","),
  );
  return [header, ...body].join("\r\n");
}

export function parseAttendanceCsv(raw: string): {
  rows: ExpectedAttendanceRow[];
  errors: string[];
} {
  const lines = raw
    .trim()
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return { rows: [], errors: ["CSV is empty."] };

  const headerCells = splitCsvLine(lines[0] ?? "").map((c) => c.toLowerCase());
  const hasHeader =
    headerCells.includes("shiftkey") ||
    headerCells.includes("shift_key") ||
    headerCells.includes("expectedcount");
  const start = hasHeader ? 1 : 0;

  const rows: ExpectedAttendanceRow[] = [];
  const errors: string[] = [];

  for (let i = start; i < lines.length; i++) {
    const cells = splitCsvLine(lines[i] ?? "");
    const candidate = {
      shiftKey: cells[0] ?? "",
      verticalCategory: (cells[1] ?? "UR").toUpperCase(),
      expectedCount: Number(cells[2] ?? ""),
    };
    const res = expectedAttendanceRowSchema.safeParse(candidate);
    if (res.success) rows.push(res.data);
    else {
      errors.push(
        `Line ${i + 1}: ${res.error.issues.map((iss) => `${iss.path.join(".")} ${iss.message}`).join("; ")}`,
      );
    }
  }
  return { rows, errors };
}

export function vacanciesToCsv(rows: VacancyRow[]): string {
  const header =
    "postCode,postName,regionCode,verticalCategory,vacancies,cutoffLow,cutoffMid,cutoffHigh";
  const body = rows.map((r) =>
    [
      r.postCode,
      r.postName,
      r.regionCode,
      r.verticalCategory,
      r.vacancies,
      r.cutoffLow ?? "",
      r.cutoffMid ?? "",
      r.cutoffHigh ?? "",
    ]
      .map(escapeCsvCell)
      .join(","),
  );
  return [header, ...body].join("\r\n");
}

export function parseVacanciesCsv(raw: string): {
  rows: VacancyRow[];
  errors: string[];
} {
  const lines = raw
    .trim()
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return { rows: [], errors: ["CSV is empty."] };

  const headerCells = splitCsvLine(lines[0] ?? "").map((c) => c.toLowerCase());
  const hasHeader =
    headerCells.includes("postcode") ||
    headerCells.includes("post_code") ||
    headerCells.includes("postname");
  const start = hasHeader ? 1 : 0;

  const rows: VacancyRow[] = [];
  const errors: string[] = [];

  for (let i = start; i < lines.length; i++) {
    const cells = splitCsvLine(lines[i] ?? "");
    const candidate = {
      postCode: cells[0] ?? "",
      postName: cells[1] ?? "",
      regionCode: cells[2] || "ALL",
      verticalCategory: (cells[3] ?? "UR").toUpperCase(),
      vacancies: Number(cells[4] ?? ""),
      cutoffLow: cells[5] ? cells[5] : null,
      cutoffMid: cells[6] ? cells[6] : null,
      cutoffHigh: cells[7] ? cells[7] : null,
    };
    const res = vacancyRowSchema.safeParse(candidate);
    if (res.success) rows.push(res.data);
    else {
      errors.push(
        `Line ${i + 1}: ${res.error.issues.map((iss) => `${iss.path.join(".")} ${iss.message}`).join("; ")}`,
      );
    }
  }
  return { rows, errors };
}

export function getCutoffBandError(row: VacancyRow): string | null {
  const low = row.cutoffLow ? Number(row.cutoffLow) : null;
  const mid = row.cutoffMid ? Number(row.cutoffMid) : null;
  const high = row.cutoffHigh ? Number(row.cutoffHigh) : null;

  if (low !== null && !Number.isFinite(low)) return "Invalid Low";
  if (mid !== null && !Number.isFinite(mid)) return "Invalid Mid";
  if (high !== null && !Number.isFinite(high)) return "Invalid High";

  if (low !== null && mid !== null && low > mid) {
    return "Low > Mid";
  }
  if (mid !== null && high !== null && mid > high) {
    return "Mid > High";
  }
  if (low !== null && high !== null && low > high) {
    return "Low > High";
  }
  return null;
}
