import { describe, expect, it } from "bun:test";
import { numericStringSchema } from "../contracts";
import {
  ADMIN_ROLES,
  HORIZONTAL_CATEGORIES,
  INDIAN_STATES_UTS,
  NORMALIZED_SUBJECTS,
  PAPER_LANGUAGE_CODES,
  PAPER_LANGUAGES,
  RRB_ZONE_CODES,
  RRB_ZONES,
  regionCodeSchema,
  STATE_UT_CODES,
  VERTICAL_CATEGORIES,
} from "../core/enums";

describe("@repo/shared canonical enums", () => {
  it("contains exact canonical counts", () => {
    expect(VERTICAL_CATEGORIES).toHaveLength(5);
    expect(HORIZONTAL_CATEGORIES).toHaveLength(6);
    expect(INDIAN_STATES_UTS).toHaveLength(36);
    expect(STATE_UT_CODES).toHaveLength(36);
    expect(RRB_ZONES).toHaveLength(21);
    expect(RRB_ZONE_CODES).toHaveLength(21);
    expect(PAPER_LANGUAGES).toHaveLength(15);
    expect(PAPER_LANGUAGE_CODES).toHaveLength(15);
    expect(NORMALIZED_SUBJECTS).toHaveLength(4);
    expect(ADMIN_ROLES).toEqual(["SUPER_ADMIN", "KEY_MODERATOR", "SUPPORT"]);
  });

  it("includes Prayagraj display label with code", () => {
    const prayagraj = RRB_ZONES.find((z) => z.code === "RRB_PRAYAGRAJ");
    expect(prayagraj?.label).toBe("Prayagraj (Allahabad)");
    expect(regionCodeSchema.parse("RRB_PRAYAGRAJ")).toBe("RRB_PRAYAGRAJ");
    expect(regionCodeSchema.parse("DL")).toBe("DL");
  });

  it("has unique codes across states, zones, and languages", () => {
    expect(new Set(STATE_UT_CODES).size).toBe(36);
    expect(new Set(RRB_ZONE_CODES).size).toBe(21);
    expect(new Set(PAPER_LANGUAGE_CODES).size).toBe(15);
  });

  it("validates fixed-point decimal strings", () => {
    expect(numericStringSchema.safeParse("142.75000").success).toBe(true);
    expect(numericStringSchema.safeParse("-0.33333").success).toBe(true);
    expect(numericStringSchema.safeParse("12.123456").success).toBe(false);
    expect(numericStringSchema.safeParse("abc").success).toBe(false);
  });
});
