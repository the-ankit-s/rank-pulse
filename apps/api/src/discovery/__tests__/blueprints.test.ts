import { describe, expect, test } from "bun:test";
import type { ExamBlueprintDto } from "@repo/shared";
import { classifyDiscoveredExam } from "../answer-keys/classifier";
import {
  applyBlueprintToDiscoveryPayload,
  matchExamBlueprint,
  STARTER_EXAM_BLUEPRINTS,
} from "../blueprints/blueprints";

function toDtoList(): ExamBlueprintDto[] {
  return STARTER_EXAM_BLUEPRINTS.map((bp, idx) => ({
    ...bp,
    id: `00000000-0000-4000-8000-0000000000${String(idx + 1).padStart(2, "0")}`,
    updatedBy: null,
    createdAt: "2026-12-28T00:00:00.000Z",
    updatedAt: "2026-12-28T00:00:00.000Z",
  }));
}

describe("exam config blueprints", () => {
  test("matches enabled blueprints strictly by priority, keywords, and optional host patterns", () => {
    const blueprints = toDtoList();

    const cpo = matchExamBlueprint(
      "SSC CPO SI CAPF Answer Key 2026",
      ["sscexams.cbexams.com"],
      blueprints,
    );
    expect(cpo?.slugKey).toBe("ssc-cpo-tier-1");

    const groupD = matchExamBlueprint(
      "Railway RRB Group-D CEN 08/2026 Answer Key",
      ["rrb.digialm.com"],
      blueprints,
    );
    expect(groupD?.slugKey).toBe("rrb-group-d");

    // Disabled blueprint must be skipped.
    const disabledList = blueprints.map((b) =>
      b.slugKey === "ssc-cgl-tier-1" ? { ...b, enabled: false } : b,
    );
    expect(
      matchExamBlueprint("SSC CGL Tier 1 Answer Key 2026", [], disabledList),
    ).toBeNull();
  });

  test("applies blueprint defaults, sets HIGH confidence, and clears fallback Verify flags", () => {
    const blueprints = toDtoList();
    const cpo = blueprints.find((b) => b.slugKey === "ssc-cpo-tier-1");
    expect(cpo).toBeDefined();
    if (!cpo) return;

    const base = classifyDiscoveredExam({
      rawTitle: "SSC CPO Answer Key 2026",
      links: [{ label: "Portal", url: "https://ssc.gov.in/" }],
      existingCycles: [],
    });
    expect(base.suggestedPayload.verifyFlags).toContain("MARKING_SCHEME");

    const enriched = applyBlueprintToDiscoveryPayload(
      base.suggestedPayload,
      base.detectedHosts,
      cpo,
    );
    expect(enriched.confidence).toBe("HIGH");
    expect(enriched.blueprintName).toBe("SSC CPO Tier 1");
    expect(enriched.blueprintId).toBe(cpo.id);
    expect(enriched.verifyFlags).not.toContain("MARKING_SCHEME");
    expect(enriched.verifyFlags).not.toContain("PARSER_TEMPLATE");
    expect(enriched.suggestedParserKey).toBe("ssc-eduquity");
    expect(enriched.normalizationPresetKey).toBe("ssc-equipercentile-new");
    expect(enriched.allowedHosts).toContain("sscexams.cbexams.com");
  });
});
