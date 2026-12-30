import { describe, expect, it } from "bun:test";
import { evaluateQuarantine } from "../../ingestion/scoring/quarantine";
import { scoreParsedQuestions } from "../../ingestion/scoring/scoring";
import {
  extractMultiPartLinks,
  parseMultiPartResponseSheets,
  parseResponseSheetHtml,
} from "../core/multi-part";
import { parseResponseSheetHtmlWithTrace } from "../core/trace";
import { SSC_EDUQUITY_PROFILE_V1 } from "../presets/ssc-eduquity";

const EDUQUITY_PART_A_8ROW = `
<!doctype html>
<html>
<body>
  <script type="text/javascript">/* ASP.NET ScriptManager1 */</script>
  <table>
    <tr><td>Roll No.</td><td>:&nbsp;&nbsp;2201998877</td></tr>
    <tr><td>Candidate Name</td><td>:&nbsp;&nbsp;ROHIT VERMA</td></tr>
    <tr><td>Exam Level</td><td>:&nbsp;&nbsp;<select id="ddltest"><option selected="selected" value="1">Sub-Inspector in Delhi Police and CAPF Exam, 2026</option></select></td></tr>
    <tr><td>Test Date</td><td>:&nbsp;&nbsp;25 Nov 2026</td></tr>
    <tr><td>Test Time and Shift</td><td>:&nbsp;&nbsp;09:00 AM (Shift-1)</td></tr>
    <tr><td>Centre Name</td><td>:&nbsp;&nbsp;ION DIGITAL ZONE NOIDA</td></tr>
  </table>
  <a id="P1" href="https://sscexams.cbexams.com/SicpoT12026/ViewCandResponse.aspx?enckey=ABC" aria-current="page">Click Here for PART-A</a>
  <a id="P2" href="https://sscexams.cbexams.com/SicpoT12026/ViewCandResponse2.aspx?enckey=ABC">Click Here for PART-B</a>
  <a id="P_EVIL" href="https://evil.example.com/steal.aspx">External</a>
  <p><b>PART-A (General Intelligence and Reasoning)</b></p>
  <table>
    <tbody>
      <tr><td colspan="2"></td></tr>
      <tr><td colspan="2"><a href="Challenge_Item.aspx">Challenge</a></td></tr>
      <tr><td>Q.No:&nbsp;1</td><td><img src="./ViewCandResponse_files/q1.jpg" /></td></tr>
      <tr><td bgcolor="green"></td><td><img src="./ViewCandResponse_files/opt_a1.jpg" /></td></tr>
      <tr><td></td><td><img src="./ViewCandResponse_files/opt_a2.jpg" /></td></tr>
      <tr><td></td><td><img src="./ViewCandResponse_files/opt_a3.jpg" /></td></tr>
      <tr><td></td><td><img src="./ViewCandResponse_files/opt_a4.jpg" /></td></tr>
      <tr style="display:none"><td></td></tr>
    </tbody>
  </table>
  <table>
    <tbody>
      <tr><td colspan="2"></td></tr>
      <tr><td colspan="2"><a href="Challenge_Item.aspx">Challenge</a></td></tr>
      <tr><td>Q.No:&nbsp;2</td><td><img src="./ViewCandResponse_files/q2.jpg" /></td></tr>
      <tr><td bgcolor="yellow"></td><td><img src="./ViewCandResponse_files/opt_b1.jpg" /></td></tr>
      <tr><td bgcolor="red"></td><td><img src="./ViewCandResponse_files/opt_b2.jpg" /></td></tr>
      <tr><td></td><td><img src="./ViewCandResponse_files/opt_b3.jpg" /></td></tr>
      <tr><td></td><td><img src="./ViewCandResponse_files/opt_b4.jpg" /></td></tr>
      <tr style="display:none"><td></td></tr>
    </tbody>
  </table>
</body>
</html>
`;

// Official ViewCandResponse4.htm layout has 7 rows (no leading spacer row!)
const EDUQUITY_PART_D_7ROW = `
<!doctype html>
<html>
<body>
  <script type="text/javascript">/* ASP.NET ScriptManager1 */</script>
  <table>
    <tr><td>Roll No.</td><td>:&nbsp;&nbsp;2201998877</td></tr>
    <tr><td>Candidate Name</td><td>:&nbsp;&nbsp;ROHIT VERMA</td></tr>
    <tr><td>Exam Level</td><td>:&nbsp;&nbsp;<select id="ddltest"><option value="1">Sub-Inspector in Delhi Police and CAPF Exam, 2026</option></select></td></tr>
    <tr><td>Test Date</td><td>:&nbsp;&nbsp;25 Nov 2026</td></tr>
    <tr><td>Test Time and Shift</td><td>:&nbsp;&nbsp;09:00 AM (Shift-1)</td></tr>
    <tr><td>Centre Name</td><td>:&nbsp;&nbsp;ION DIGITAL ZONE NOIDA</td></tr>
  </table>
  <p><b>PART-D (English Comprehension)</b></p>
  <table>
    <tbody>
      <tr><td colspan="2"><a href="Challenge_Item.aspx">Challenge</a></td></tr>
      <tr><td>Q.No:&nbsp;76</td><td><img src="./ViewCandResponse4_files/q76.jpg" /></td></tr>
      <tr><td></td><td><img src="./ViewCandResponse4_files/opt_76_1.jpg" /></td></tr>
      <tr><td bgcolor="yellow"></td><td><img src="./ViewCandResponse4_files/opt_76_2.jpg" /></td></tr>
      <tr><td bgcolor="red"></td><td><img src="./ViewCandResponse4_files/opt_76_3.jpg" /></td></tr>
      <tr><td></td><td><img src="./ViewCandResponse4_files/opt_76_4.jpg" /></td></tr>
      <tr><td bgcolor="gray">Not Answered</td></tr>
    </tbody>
  </table>
  <table>
    <tbody>
      <tr><td colspan="2"><a href="Challenge_Item.aspx">Challenge</a></td></tr>
      <tr><td>Q.No:&nbsp;77</td><td><img src="./ViewCandResponse4_files/q77.jpg" /></td></tr>
      <tr><td></td><td><img src="./ViewCandResponse4_files/opt_77_1.jpg" /></td></tr>
      <tr><td bgcolor="yellow"></td><td><img src="./ViewCandResponse4_files/opt_77_2.jpg" /></td></tr>
      <tr><td></td><td><img src="./ViewCandResponse4_files/opt_77_3.jpg" /></td></tr>
      <tr><td></td><td><img src="./ViewCandResponse4_files/opt_77_4.jpg" /></td></tr>
      <tr><td bgcolor="gray">Not Answered</td></tr>
    </tbody>
  </table>
</body>
</html>
`;

describe("SSC Eduquity (cbexams.com) declarative parser", () => {
  it("parses 8-row PART-A and 7-row PART-D structurally with bgcolor status decoding and optional DOB", () => {
    const partA = parseResponseSheetHtml(
      EDUQUITY_PART_A_8ROW,
      SSC_EDUQUITY_PROFILE_V1,
    );
    expect(partA.metadata).toEqual({
      candidateName: "ROHIT VERMA",
      rollNumber: "2201998877",
      dob: "",
      examDate: "25 Nov 2026",
      examTime: "09:00 AM (Shift-1)",
      venue: "ION DIGITAL ZONE NOIDA",
      examSubject: "Sub-Inspector in Delhi Police and CAPF Exam, 2026",
    });
    expect(partA.questions).toHaveLength(2);
    expect(partA.questions[0]?.normalizedSubject).toBe("Subject-1");
    expect(partA.questions[0]?.status).toBe("RIGHT");
    expect(partA.questions[0]?.chosenOption).toBe("1");
    expect(partA.questions[0]?.officialKey).toBe("1");
    expect(partA.questions[0]?.chosenCanonicalOptionKey).toBeTruthy();
    expect(partA.questions[0]?.options[0]?.rawText).toBe("opt_a1.jpg");

    expect(partA.questions[1]?.status).toBe("WRONG");
    expect(partA.questions[1]?.chosenOption).toBe("2");
    expect(partA.questions[1]?.officialKey).toBe("1");

    const partD = parseResponseSheetHtml(
      EDUQUITY_PART_D_7ROW,
      SSC_EDUQUITY_PROFILE_V1,
    );
    expect(partD.questions).toHaveLength(2);
    expect(partD.questions[0]?.normalizedSubject).toBe("Subject-4");
    expect(partD.questions[0]?.status).toBe("WRONG");
    expect(partD.questions[0]?.chosenOption).toBe("3");
    expect(partD.questions[0]?.officialKey).toBe("2");
    expect(partD.questions[1]?.status).toBe("UNATTEMPTED");
    expect(partD.questions[1]?.chosenOption).toBe("");
    expect(partD.questions[1]?.officialKey).toBe("2");
  });

  it("extracts only same-origin sibling part links and merges multi-part sheets without duplicates", () => {
    const siblings = extractMultiPartLinks(
      EDUQUITY_PART_A_8ROW,
      SSC_EDUQUITY_PROFILE_V1,
      "https://sscexams.cbexams.com/SicpoT12026/ViewCandResponse.aspx?enckey=ABC",
    );
    expect(siblings).toEqual([
      "https://sscexams.cbexams.com/SicpoT12026/ViewCandResponse2.aspx?enckey=ABC",
    ]);

    const merged = parseMultiPartResponseSheets(
      [EDUQUITY_PART_A_8ROW, EDUQUITY_PART_D_7ROW, EDUQUITY_PART_A_8ROW],
      SSC_EDUQUITY_PROFILE_V1,
    );
    expect(merged.questions.map((q) => q.questionId)).toEqual([
      "1",
      "2",
      "76",
      "77",
    ]);

    const scheme = {
      rightMarks: "1.00000",
      wrongMarks: "0.25000",
      maxMarks: "100.00000",
      bonusPolicy: "INCLUDE_IN_TOTAL" as const,
    };
    const { score } = scoreParsedQuestions(merged.questions, scheme);
    // 1 right (+1.00), 2 wrong (-0.50), 1 unattempted (0) = 0.50000
    expect(score.rawScore).toBe("0.50000");

    const qEval = evaluateQuarantine({
      html: EDUQUITY_PART_A_8ROW,
      parsed: merged,
      profile: SSC_EDUQUITY_PROFILE_V1,
      markingScheme: scheme,
      score,
    });
    expect(qEval.quarantined).toBe(false);
  });

  it("handles blank PART-A metadata cells without capturing literal colons and merges metadata across parts", () => {
    const partABlankMeta = `
      <!doctype html>
      <html><body>
        <table>
          <tr><td>Roll No.</td><td>:&nbsp;&nbsp;&nbsp;</td></tr>
          <tr><td>Candidate Name</td><td>:&nbsp;&nbsp;&nbsp;</td></tr>
          <tr><td>Exam Level</td><td>:&nbsp;&nbsp;<select id="ddltest"><option selected="selected" value="1">Sub-Inspector in Delhi Police and CAPF Exam, 2026</option></select></td></tr>
          <tr><td>Test Date</td><td>:&nbsp;&nbsp;&nbsp;</td></tr>
          <tr><td>Test Time and Shift</td><td>:&nbsp;&nbsp;&nbsp;</td></tr>
          <tr><td>Centre Name</td><td>:&nbsp;&nbsp;&nbsp;</td></tr>
        </table>
        <input type="submit" id="P1" value="Click Here for PART-A" disabled="disabled" />
        <input type="submit" id="P2" value="Click Here for PART-B" />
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
      </body></html>
    `;

    // Standalone PART-A accurately reports all 5 blank metadata fields as failed (never literal ":").
    expect(() =>
      parseResponseSheetHtml(partABlankMeta, SSC_EDUQUITY_PROFILE_V1),
    ).toThrow(/candidateName.*rollNumber.*examDate.*examTime.*venue/);

    // Trace mode returns INCOMPLETE_PART_METADATA with partial extracted questions so Sandbox stays inspectable.
    const tracedPartA = parseResponseSheetHtmlWithTrace(
      partABlankMeta,
      SSC_EDUQUITY_PROFILE_V1,
    );
    expect(tracedPartA.parsed).toBeNull();
    expect(tracedPartA.code).toBe("INCOMPLETE_PART_METADATA");
    expect(tracedPartA.partialQuestions).toHaveLength(1);
    expect(tracedPartA.partialQuestions?.[0]?.normalizedSubject).toBe(
      "Subject-1",
    );

    // ASP.NET WebForms postback buttons expand to same-origin ViewCandResponse*.aspx sibling URLs.
    const aspSiblings = extractMultiPartLinks(
      partABlankMeta,
      SSC_EDUQUITY_PROFILE_V1,
      "https://sscexams.cbexams.com/SicpoT12026/ViewCandResponse.aspx?EncKey=TOKEN123",
    );
    expect(aspSiblings).toEqual([
      "https://sscexams.cbexams.com/SicpoT12026/ViewCandResponse2.aspx?EncKey=TOKEN123",
      "https://sscexams.cbexams.com/SicpoT12026/ViewCandResponse3.aspx?EncKey=TOKEN123",
      "https://sscexams.cbexams.com/SicpoT12026/ViewCandResponse4.aspx?EncKey=TOKEN123",
    ]);

    // Concatenated multi-document HTML paste splits cleanly, merges metadata from PART-D, and keeps sections distinct.
    const concatenated = `${partABlankMeta}\n${EDUQUITY_PART_D_7ROW}`;
    const parsed = parseResponseSheetHtml(
      concatenated,
      SSC_EDUQUITY_PROFILE_V1,
    );
    expect(parsed.metadata.candidateName).toBe("ROHIT VERMA");
    expect(parsed.metadata.rollNumber).toBe("2201998877");
    expect(parsed.metadata.examDate).toBe("25 Nov 2026");
    expect(parsed.metadata.examTime).toBe("09:00 AM (Shift-1)");
    expect(parsed.metadata.venue).toBe("ION DIGITAL ZONE NOIDA");
    expect(parsed.questions).toHaveLength(3);
    expect(parsed.questions[0]?.normalizedSubject).toBe("Subject-1");
    expect(parsed.questions[1]?.normalizedSubject).toBe("Subject-4");
    expect(parsed.questions[2]?.normalizedSubject).toBe("Subject-4");
  });
});
