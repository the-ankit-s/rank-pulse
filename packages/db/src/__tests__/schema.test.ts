import { describe, expect, it } from "bun:test";
import { getTableConfig } from "drizzle-orm/pg-core";
import {
  auditLogs,
  examCycleFormulaSlots,
  examCycles,
  normalizationFormulas,
  parserProfiles,
  quarantine,
  scoreSnapshots,
  submissions,
} from "../schema";

describe("@repo/db schema invariants", () => {
  it("uses NUMERIC(12,5) for all score and threshold columns", () => {
    const snapshotCols = getTableConfig(scoreSnapshots).columns;
    const numericNames = [
      "raw_score",
      "bonus_marks",
      "normalized_score",
      "accuracy_pct",
      "score_diff_from_previous",
    ];
    for (const colName of numericNames) {
      const col = snapshotCols.find((c) => c.name === colName);
      expect(col?.getSQLType()).toBe("numeric(12, 5)");
    }

    const formulaCols = getTableConfig(normalizationFormulas).columns;
    expect(
      formulaCols.find((c) => c.name === "score_floor")?.getSQLType(),
    ).toBe("numeric(12, 5)");
    expect(
      formulaCols.find((c) => c.name === "score_ceiling")?.getSQLType(),
    ).toBe("numeric(12, 5)");

    const cycleCols = getTableConfig(examCycles).columns;
    expect(
      cycleCols
        .find((c) => c.name === "parse_failure_threshold_pct")
        ?.getSQLType(),
    ).toBe("numeric(12, 5)");
  });

  it("uses timestamptz for submissions.dob and audit timestamps", () => {
    const dob = getTableConfig(submissions).columns.find(
      (c) => c.name === "dob",
    );
    expect(dob?.getSQLType()).toBe("timestamp with time zone");

    const auditCreated = getTableConfig(auditLogs).columns.find(
      (c) => c.name === "created_at",
    );
    expect(auditCreated?.getSQLType()).toBe("timestamp with time zone");
  });

  it("defines unique versioning indexes and active partial indexes", () => {
    const parserIdxNames = getTableConfig(parserProfiles).indexes.map(
      (i) => i.config.name,
    );
    expect(parserIdxNames).toContain("parser_profiles_cycle_version_uidx");

    const formulaIdxNames = getTableConfig(normalizationFormulas).indexes.map(
      (i) => i.config.name,
    );
    expect(formulaIdxNames).toContain(
      "normalization_formulas_cycle_version_uidx",
    );
    expect(formulaIdxNames).toContain(
      "normalization_formulas_cycle_slot_version_idx",
    );
    expect(formulaIdxNames).toContain("normalization_formulas_global_tpl_idx");

    const slotIdxNames = getTableConfig(examCycleFormulaSlots).indexes.map(
      (i) => i.config.name,
    );
    expect(slotIdxNames).toContain("exam_cycle_formula_slots_cycle_slot_uidx");

    const snapshotIdxNames = getTableConfig(scoreSnapshots).indexes.map(
      (i) => i.config.name,
    );
    expect(snapshotIdxNames).toContain(
      "score_snapshots_cycle_sub_version_uidx",
    );

    const submissionIdxNames = getTableConfig(submissions).indexes.map(
      (i) => i.config.name,
    );
    expect(submissionIdxNames).toContain("submissions_active_shift_idx");
    expect(submissionIdxNames).toContain("submissions_active_category_idx");

    const quarantineIdxNames = getTableConfig(quarantine).indexes.map(
      (i) => i.config.name,
    );
    expect(quarantineIdxNames).toContain("quarantine_cycle_status_created_idx");
  });
});
