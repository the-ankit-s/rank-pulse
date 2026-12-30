import { describe, expect, it } from "bun:test";
import {
  checkExamIdentityMatch,
  detectExamFamilyFromText,
  detectExamFamilyFromUrl,
} from "../scoring/exam-identity";

describe("cross-exam identity safeguard", () => {
  it("detects CPO and CGL families from official URLs and exam subjects", () => {
    expect(
      detectExamFamilyFromUrl(
        "https://sscexams.cbexams.com/SicpoT12026kdsjbfkQchallengeieuhdncbcNov25/ViewCandResponse.aspx?enckey=abc",
      ),
    ).toBe("CPO");
    expect(
      detectExamFamilyFromUrl(
        "https://sscexams.cbexams.com/CglT12026abc/ViewCandResponse.aspx?enckey=xyz",
      ),
    ).toBe("CGL");
    expect(
      detectExamFamilyFromText(
        "Sub-Inspector in Delhi Police and Central Armed Police Forces Examination, 2026",
      ),
    ).toBe("CPO");
    expect(
      detectExamFamilyFromText(
        "Combined Graduate Level Examination (Tier-I), 2026",
      ),
    ).toBe("CGL");
  });

  it("blocks SSC CPO links and sheets submitted to SSC CGL", () => {
    const urlCheck = checkExamIdentityMatch({
      cycleSlug: "ssc-cgl-2026-t1",
      cycleName: "SSC CGL Tier 1 (2026)",
      url: "https://sscexams.cbexams.com/SicpoT12026kdsjbfkQchallengeieuhdncbcNov25/ViewCandResponse.aspx?enckey=123",
    });
    expect(urlCheck.ok).toBe(false);
    if (!urlCheck.ok) {
      expect(urlCheck.code).toBe("EXAM_MISMATCH");
      expect(urlCheck.detectedFamily).toBe("CPO");
      expect(urlCheck.expectedFamily).toBe("CGL");
    }

    const subjCheck = checkExamIdentityMatch({
      cycleSlug: "ssc-cgl-2026-t1",
      cycleName: "SSC CGL Tier 1 (2026)",
      examSubject:
        "Sub-Inspector in Delhi Police and Central Armed Police Forces Examination, 2026",
    });
    expect(subjCheck.ok).toBe(false);
  });

  it("accepts matching exam sheets and generic unknown cycles without false positives", () => {
    expect(
      checkExamIdentityMatch({
        cycleSlug: "ssc-cpo-tier-1-2026",
        cycleName: "SSC CPO Tier 1 (2026)",
        url: "https://sscexams.cbexams.com/SicpoT12026abc/ViewCandResponse.aspx?enckey=123",
        examSubject:
          "Sub-Inspector in Delhi Police and Central Armed Police Forces Examination, 2026",
      }).ok,
    ).toBe(true);

    expect(
      checkExamIdentityMatch({
        cycleSlug: "custom-state-exam-2026",
        cycleName: "Custom State Exam 2026",
        url: "https://example.gov.in/response.html",
        examSubject: "State Recruitment Paper",
      }).ok,
    ).toBe(true);
  });

  it("enforces optional declarative integrity.examMatch rules", () => {
    const bad = checkExamIdentityMatch({
      cycleSlug: "ssc-cgl-2026-t1",
      cycleName: "SSC CGL Tier 1 (2026)",
      examSubject: "Junior Engineer (Civil)",
      examMatch: {
        examSubjectKeywords: ["combined graduate level"],
        forbiddenKeywords: ["sub-inspector"],
      },
    });
    expect(bad.ok).toBe(false);
  });
});
