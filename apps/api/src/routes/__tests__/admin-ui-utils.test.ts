import { describe, expect, it } from "bun:test";
import { computeJsonDiff } from "../../../../web/src/components/admin/audit/json-diff";
import {
  attendanceToCsv,
  escapeCsvCell,
  getCutoffBandError,
  parseAttendanceCsv,
  parseVacanciesCsv,
  vacanciesToCsv,
} from "../../../../web/src/components/admin/data/data-csv-utils";
import { parseKeyEntriesImport } from "../../../../web/src/components/admin/final-key/key-import-utils";

describe("Admin UI pure utilities", () => {
  it("parses CSV and JSON final-key imports and surfaces invalid lines", () => {
    const csvRes = parseKeyEntriesImport(
      [
        "shiftKey,questionId,officialKey,transition",
        "2026-09-10-S1,Q101,B,RIGHT",
        "2026-09-10-S1,Q102,BONUS,BONUS",
        ",Q103,A,INVALID_TRANS",
      ].join("\n"),
    );
    expect(csvRes.entries.length).toBe(2);
    expect(csvRes.entries[1]?.transition).toBe("BONUS");
    expect(csvRes.errors.length).toBe(1);

    const jsonRes = parseKeyEntriesImport(
      JSON.stringify([
        {
          shiftKey: "S1",
          questionId: "Q1",
          officialKey: "DROPPED",
          transition: "DROPPED",
        },
      ]),
    );
    expect(jsonRes.errors.length).toBe(0);
    expect(jsonRes.entries.length).toBe(1);
  });

  it("round-trips attendance and vacancy CSV safely and escapes formulas", () => {
    expect(escapeCsvCell("=SUM(A1:A2)")).toBe("'=SUM(A1:A2)");
    expect(escapeCsvCell('Hello "World"')).toBe('"Hello ""World"""');

    const attRows = [
      { shiftKey: "S1", verticalCategory: "UR" as const, expectedCount: 1500 },
      { shiftKey: "S2", verticalCategory: "OBC" as const, expectedCount: 900 },
    ];
    const attParsed = parseAttendanceCsv(attendanceToCsv(attRows));
    expect(attParsed.errors.length).toBe(0);
    expect(attParsed.rows).toEqual(attRows);

    const vacRows = [
      {
        postCode: "ASO",
        postName: "Assistant Section Officer",
        regionCode: "DL",
        verticalCategory: "UR" as const,
        vacancies: 42,
        cutoffLow: "140.00000",
        cutoffMid: "145.00000",
        cutoffHigh: "150.00000",
      },
    ];
    const vacParsed = parseVacanciesCsv(vacanciesToCsv(vacRows));
    expect(vacParsed.errors.length).toBe(0);
    expect(vacParsed.rows).toEqual(vacRows);

    expect(
      getCutoffBandError(vacRows[0] as (typeof vacRows)[number]),
    ).toBeNull();
    expect(
      getCutoffBandError({
        ...vacRows[0],
        cutoffLow: "160.00000",
        cutoffMid: "145.00000",
      } as (typeof vacRows)[number]),
    ).toBe("Low > Mid");
  });

  it("computes nested field-level added/removed/changed JSON diffs", () => {
    const diff = computeJsonDiff(
      {
        hostConcurrency: 5,
        flags: { charts: true, legacy: "on" },
        unchanged: "same",
      },
      {
        hostConcurrency: 12,
        flags: { charts: false, extra: "new" },
        unchanged: "same",
      },
    );

    const byPath = new Map(diff.map((d) => [d.path, d]));
    expect(byPath.get("hostConcurrency")?.kind).toBe("changed");
    expect(byPath.get("flags.charts")?.kind).toBe("changed");
    expect(byPath.get("flags.legacy")?.kind).toBe("removed");
    expect(byPath.get("flags.extra")?.kind).toBe("added");
    expect(byPath.get("unchanged")?.kind).toBe("unchanged");
  });
});
