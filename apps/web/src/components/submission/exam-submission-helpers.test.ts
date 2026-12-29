import { describe, expect, test } from "bun:test";
import {
  detectPortalHost,
  formatExamDateRange,
  formatMarkingLabel,
  normalizeDecimalInput,
  trimDecimalZeroes,
  UNIVERSAL_CALC_PRESETS,
} from "./exam-submission-helpers";

describe("exam-submission-helpers", () => {
  test("detectPortalHost classifies Eduquity, TCS iON, SSC, other, empty, and invalid URLs", () => {
    expect(detectPortalHost("").portal).toBe("EMPTY");
    expect(detectPortalHost("not-a-url").valid).toBe(false);
    expect(detectPortalHost("ftp://example.com/sheet").portal).toBe("INVALID");

    expect(
      detectPortalHost(
        "https://ssc.digialm.com/per/g27/pub/2207/touchstone/AssessmentQPHTMLMode1/sheet.html",
      ),
    ).toMatchObject({ valid: true, portal: "TCS_ION", label: "TCS iON" });

    expect(
      detectPortalHost(
        "https://sscexams.cbexams.com/SicpoT12026/ViewCandResponse3.aspx?enckey=abc",
      ),
    ).toMatchObject({
      valid: true,
      portal: "EDUQUITY",
      label: "SSC Eduquity",
    });

    expect(
      detectPortalHost(
        "http://localhost:4010/SicpoT12026/ViewCandResponse3.aspx?enckey=abc",
      ),
    ).toMatchObject({
      valid: true,
      portal: "EDUQUITY",
      label: "SSC Eduquity",
    });

    expect(detectPortalHost("https://ssc.gov.in/response/sheet")).toMatchObject(
      {
        valid: true,
        portal: "SSC_PORTAL",
        label: "SSC Portal",
      },
    );

    expect(detectPortalHost("https://example.org/key.html")).toMatchObject({
      valid: true,
      portal: "OTHER",
      label: "Valid URL",
    });
  });

  test("trimDecimalZeroes and formatMarkingLabel avoid floating-point formatting noise", () => {
    expect(trimDecimalZeroes("2.00000")).toBe("2");
    expect(trimDecimalZeroes("0.50000")).toBe("0.5");
    expect(trimDecimalZeroes("0.33333")).toBe("0.33333");
    expect(trimDecimalZeroes("100")).toBe("100");

    expect(
      formatMarkingLabel({
        rightMarks: "2.00000",
        wrongMarks: "0.50000",
        maxMarks: "200.00000",
        bonusIncludedInTotal: true,
      }),
    ).toBe("+2 / −0.5");

    expect(
      formatMarkingLabel({
        rightMarks: "1.00000",
        wrongMarks: "-0.25000",
        maxMarks: "100.00000",
        bonusIncludedInTotal: false,
      }),
    ).toBe("+1 / −0.25");
  });

  test("formatExamDateRange returns clean window or null", () => {
    expect(formatExamDateRange(null, null)).toBeNull();
    expect(
      formatExamDateRange("2026-11-09T00:00:00Z", "2026-11-12T00:00:00Z"),
    ).toContain("Nov");
  });

  test("universal presets and decimal normalization stay valid", () => {
    expect(UNIVERSAL_CALC_PRESETS.length).toBeGreaterThanOrEqual(4);
    expect(normalizeDecimalInput(" +2.5 ")).toBe("2.5");
    for (const p of UNIVERSAL_CALC_PRESETS) {
      expect(/^\d+(\.\d{1,5})?$/.test(p.rightMarks)).toBe(true);
      expect(/^\d+(\.\d{1,5})?$/.test(p.wrongMarks)).toBe(true);
    }
  });
});
