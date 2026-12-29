import { type FinalKeyEntry, finalKeyEntrySchema } from "@repo/shared";

export interface ParsedKeyImportResult {
  entries: FinalKeyEntry[];
  errors: string[];
}

export function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      cells.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

export function parseKeyEntriesImport(raw: string): ParsedKeyImportResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { entries: [], errors: ["Input is empty."] };
  }

  // Try JSON array first when input begins with '[' or '{'
  if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      const list = Array.isArray(parsed) ? parsed : [parsed];
      const entries: FinalKeyEntry[] = [];
      const errors: string[] = [];

      list.forEach((item, idx) => {
        const res = finalKeyEntrySchema.safeParse(item);
        if (res.success) {
          entries.push(res.data);
        } else {
          errors.push(
            `Item #${idx + 1}: ${res.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`,
          );
        }
      });

      return { entries, errors };
    } catch {
      return { entries: [], errors: ["Invalid JSON syntax."] };
    }
  }

  // Otherwise parse as CSV: shiftKey,questionId,officialKey,transition
  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const firstCells = splitCsvLine(lines[0] ?? "").map((c) => c.toLowerCase());
  const hasHeader =
    firstCells.includes("shiftkey") ||
    firstCells.includes("shift_key") ||
    firstCells.includes("questionid") ||
    firstCells.includes("question_id");

  const startIdx = hasHeader ? 1 : 0;
  const colShift = hasHeader
    ? Math.max(
        0,
        firstCells.findIndex((c) => c === "shiftkey" || c === "shift_key"),
      )
    : 0;
  const colQid = hasHeader
    ? Math.max(
        1,
        firstCells.findIndex((c) => c === "questionid" || c === "question_id"),
      )
    : 1;
  const colKey = hasHeader
    ? Math.max(
        2,
        firstCells.findIndex(
          (c) => c === "officialkey" || c === "official_key" || c === "key",
        ),
      )
    : 2;
  const colTrans = hasHeader
    ? Math.max(
        3,
        firstCells.findIndex((c) => c === "transition" || c === "action"),
      )
    : 3;

  const entries: FinalKeyEntry[] = [];
  const errors: string[] = [];

  for (let i = startIdx; i < lines.length; i++) {
    const cells = splitCsvLine(lines[i] ?? "");
    const candidate = {
      shiftKey: cells[colShift] ?? "",
      questionId: cells[colQid] ?? "",
      officialKey: cells[colKey] ?? "",
      transition: (cells[colTrans] ?? "RIGHT").toUpperCase(),
    };
    const res = finalKeyEntrySchema.safeParse(candidate);
    if (res.success) {
      entries.push(res.data);
    } else {
      errors.push(
        `Line ${i + 1}: ${res.error.issues.map((iss) => `${iss.path.join(".")} ${iss.message}`).join("; ")}`,
      );
    }
  }

  return { entries, errors };
}

export const FINAL_KEY_CSV_TEMPLATE = [
  "shiftKey,questionId,officialKey,transition",
  "25 Nov 2026|01:30 PM (Shift-2),Q101,B,RIGHT",
  "25 Nov 2026|01:30 PM (Shift-2),Q102,BONUS,BONUS",
  "25 Nov 2026|01:30 PM (Shift-2),Q103,DROPPED,DROPPED",
].join("\r\n");
