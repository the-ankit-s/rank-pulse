import { afterEach, describe, expect, it } from "bun:test";
import {
  createGlobalTemplateSchema,
  parserAssignSchema,
  updateGlobalTemplateSchema,
} from "@repo/shared";
import { app } from "../../app";
import { TCS_ION_SSC_PRESET } from "../../parser/presets";
import { SSC_EDUQUITY_PROFILE_V1 } from "../../parser/presets/ssc-eduquity";
import {
  clearCycleContextOverrides,
  invalidateParserProfileCache,
  registerCycleContextForTesting,
} from "../../parser/profile-cache";

const TEST_CYCLE_ID = "00000000-0000-4000-8000-000000000999";

const EDUQUITY_PART_A_BLANK = `<!doctype html><html><body>
  <table>
    <tr><td>Roll No.</td><td>:&nbsp;&nbsp;</td></tr>
    <tr><td>Candidate Name</td><td>:&nbsp;&nbsp;</td></tr>
    <tr><td>Exam Level</td><td>:&nbsp;&nbsp;<select id="ddltest"><option selected="selected" value="1">SSC CPO Exam 2026</option></select></td></tr>
    <tr><td>Test Date</td><td>:&nbsp;&nbsp;</td></tr>
    <tr><td>Test Time and Shift</td><td>:&nbsp;&nbsp;</td></tr>
    <tr><td>Centre Name</td><td>:&nbsp;&nbsp;</td></tr>
  </table>
  <div class="watermark-text">226130049110</div>
  <span id="lblsubject">PART-A (General Intelligence and Reasoning)</span>
  <table><tbody>
    <tr><td colspan="2"><a href="Challenge_Item.aspx">Challenge</a></td></tr>
    <tr><td>Q.No:&nbsp;1</td><td><img src="./q1.jpg" /></td></tr>
    <tr><td bgcolor="green"></td><td><img src="./o1.jpg" /></td></tr>
    <tr><td></td><td><img src="./o2.jpg" /></td></tr>
    <tr><td></td><td><img src="./o3.jpg" /></td></tr>
    <tr><td></td><td><img src="./o4.jpg" /></td></tr>
    <tr></tr>
  </tbody></table>
</body></html>`;

const EDUQUITY_PART_D_FULL = `<!doctype html><html><body>
  <table>
    <tr><td>Roll No.</td><td>:&nbsp;&nbsp;226130049110</td></tr>
    <tr><td>Candidate Name</td><td>:&nbsp;&nbsp;ANKIT SINGH</td></tr>
    <tr><td>Exam Level</td><td>:&nbsp;&nbsp;<select id="ddltest"><option selected="selected" value="1">SSC CPO Exam 2026</option></select></td></tr>
    <tr><td>Test Date</td><td>:&nbsp;&nbsp;25 Nov 2026</td></tr>
    <tr><td>Test Time and Shift</td><td>:&nbsp;&nbsp;01:30 PM (Shift-2)</td></tr>
    <tr><td>Centre Name</td><td>:&nbsp;&nbsp;NOIDA SECTOR 155</td></tr>
  </table>
  <span id="lblsubject">PART-D (English Comprehension)</span>
  <table><tbody>
    <tr><td colspan="2"><a href="Challenge_Item.aspx">Challenge</a></td></tr>
    <tr><td>Q.No:&nbsp;76</td><td><img src="./q76.jpg" /></td></tr>
    <tr><td bgcolor="yellow"></td><td><img src="./o76_1.jpg" /></td></tr>
    <tr><td bgcolor="red"></td><td><img src="./o76_2.jpg" /></td></tr>
    <tr><td></td><td><img src="./o76_3.jpg" /></td></tr>
    <tr><td></td><td><img src="./o76_4.jpg" /></td></tr>
    <tr><td bgcolor="gray">Not Answered</td></tr>
  </tbody></table>
</body></html>`;

function buildUploadFormData(
  files: { name: string; html: string }[],
): FormData {
  const form = new FormData();
  for (const f of files) {
    form.append("file", new File([f.html], f.name, { type: "text/html" }));
  }
  form.append("examCycleId", TEST_CYCLE_ID);
  form.append("verticalCategory", "UR");
  form.append("horizontalCategory", "NONE");
  form.append("gender", "MALE");
  form.append("regionCode", "DL");
  form.append("paperLanguage", "EN");
  return form;
}

afterEach(async () => {
  clearCycleContextOverrides();
  await invalidateParserProfileCache(TEST_CYCLE_ID);
});

describe("Single admin-assigned parser execution & multi-file upload", () => {
  it("validates parserAssignSchema sources and UUIDs", () => {
    const valid = parserAssignSchema.safeParse({
      examCycleId: TEST_CYCLE_ID,
      source: "template",
      sourceId: "00000000-0000-4000-8000-000000000555",
      notes: "Assign Eduquity template",
    });
    expect(valid.success).toBe(true);

    const invalidSource = parserAssignSchema.safeParse({
      examCycleId: TEST_CYCLE_ID,
      source: "auto_detect",
      sourceId: "00000000-0000-4000-8000-000000000555",
    });
    expect(invalidSource.success).toBe(false);

    const invalidUuid = parserAssignSchema.safeParse({
      examCycleId: "not-a-uuid",
      source: "version",
      sourceId: "00000000-0000-4000-8000-000000000555",
    });
    expect(invalidUuid.success).toBe(false);
  });

  it("executes ONLY the single assigned parser and ignores higher-priority variants", async () => {
    registerCycleContextForTesting({
      examCycleId: TEST_CYCLE_ID,
      parserProfileId: "00000000-0000-4000-8000-000000000201",
      parserProfileVersion: 1,
      profile: TCS_ION_SSC_PRESET,
      markingScheme: {
        rightMarks: "1.00000",
        wrongMarks: "0.25000",
        maxMarks: "100.00000",
        bonusPolicy: "INCLUDE_IN_TOTAL",
      },
      allowedHosts: [],
      parseFailureThresholdPct: "2.00000",
      variants: [
        {
          variantId: "v-eduquity-higher-prio",
          profileId: "00000000-0000-4000-8000-000000000202",
          version: 9,
          variantKey: "ssc-eduquity",
          label: "Eduquity (must NOT auto-run)",
          strategyType: "nested_block",
          priority: 1,
          enabled: true,
          fingerprint: {
            hostPatterns: ["sscexams.cbexams.com"],
            requiredSelectors: [{ type: "css", expr: "table" }],
            forbiddenSelectors: [{ type: "css", expr: ".question-pnl" }],
            textMarkers: ["Q.No:"],
          },
          profile: SSC_EDUQUITY_PROFILE_V1,
        },
      ],
    });

    // Assigned profile is TCS iON, so Eduquity HTML MUST fail (422) rather than auto-falling back.
    const rejectedRes = await app.request("/api/submissions/upload", {
      method: "POST",
      body: buildUploadFormData([
        { name: "ViewCandResponse4.htm", html: EDUQUITY_PART_D_FULL },
      ]),
    });
    expect(rejectedRes.status).toBe(422);

    // Switch assigned parser to Eduquity -> standalone blank PART-A gives INCOMPLETE_PART_METADATA.
    await invalidateParserProfileCache(TEST_CYCLE_ID);
    registerCycleContextForTesting({
      examCycleId: TEST_CYCLE_ID,
      parserProfileId: "00000000-0000-4000-8000-000000000202",
      parserProfileVersion: 2,
      profile: SSC_EDUQUITY_PROFILE_V1,
      markingScheme: {
        rightMarks: "1.00000",
        wrongMarks: "0.25000",
        maxMarks: "100.00000",
        bonusPolicy: "INCLUDE_IN_TOTAL",
      },
      allowedHosts: [],
      parseFailureThresholdPct: "2.00000",
    });

    const partialRes = await app.request("/api/submissions/upload", {
      method: "POST",
      body: buildUploadFormData([
        { name: "ViewCandResponse.htm", html: EDUQUITY_PART_A_BLANK },
      ]),
    });
    expect(partialRes.status).toBe(422);
    const partialBody = (await partialRes.json()) as {
      code?: string;
      error?: string;
    };
    expect(partialBody.code).toBe("INCOMPLETE_PART_METADATA");
    expect(partialBody.error).toContain("PART-A");

    // Multi-file upload of PART-A + PART-D succeeds (201) and merges metadata + questions cleanly.
    const okRes = await app.request("/api/submissions/upload", {
      method: "POST",
      body: buildUploadFormData([
        { name: "ViewCandResponse.htm", html: EDUQUITY_PART_A_BLANK },
        { name: "ViewCandResponse4.htm", html: EDUQUITY_PART_D_FULL },
      ]),
    });
    expect(okRes.status).toBe(201);
    const body = (await okRes.json()) as {
      parserProfileVersion: number;
      metadata: { candidateName: string; rollNumber: string };
      score: { rightCount: number; wrongCount: number; rawScore: string };
    };
    expect(body.parserProfileVersion).toBe(2);
    expect(body.metadata.candidateName).toBe("ANKIT SINGH");
    expect(body.metadata.rollNumber).toBe("226130049110");
    expect(body.score.rightCount).toBe(1);
    expect(body.score.wrongCount).toBe(1);
    expect(body.score.rawScore).toBe("0.75000");
  });

  it("validates global parser template create and update schemas", () => {
    const okCreate = createGlobalTemplateSchema.safeParse({
      variantKey: "state-psc-2026",
      notes: "Custom state exam template",
      priority: 50,
      profile: TCS_ION_SSC_PRESET,
    });
    expect(okCreate.success).toBe(true);

    const badKey = createGlobalTemplateSchema.safeParse({
      variantKey: "Bad Spaces!",
      profile: TCS_ION_SSC_PRESET,
    });
    expect(badKey.success).toBe(false);

    const okUpdate = updateGlobalTemplateSchema.safeParse({
      notes: "Updated notes",
      priority: 25,
    });
    expect(okUpdate.success).toBe(true);
  });
});
