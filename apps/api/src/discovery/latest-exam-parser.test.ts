import { describe, expect, test } from "bun:test";
import {
  checkAgeEligibility,
  computeLatestExamExpiresAt,
  computeLatestExamLifecycle,
  detectApplicationMode,
  extractLatestExamFilterFacets,
  formatBoardDisplayLabel,
  formatPostCount,
  formatReadableNoticeDate,
  generateFactualExamFaqs,
  summarizeQualifications,
} from "@repo/shared";
import {
  classifyNoticeBoard,
  cleanJobHeadline,
  parseIndianDateToIso,
  parseLatestJobDetailHtml,
  parseLatestJobListingHtml,
} from "./latest-exam-parser";

const MOCK_RRB_DETAIL = `<!doctype html>
<html>
<head><title>Railway RRB Group D CEN 10/2026 Online Form 2027</title></head>
<body>
  <table>
    <tr><td>Name Of Post :</td><td><h1>Railway RRB Group D Various Posts of Level-1 CEN 10/2026 Recruitment 2027 Apply Online for 35600 Post</h1></td></tr>
    <tr><td>Post Date / Update :</td><td>28 December 2026 | 06:17 PM</td></tr>
    <tr><td>Short Information</td><td>Indian Railway Recruitment Board has released notification for Level-1 posts. Sarkari Result® Official offers updates.</td></tr>
  </table>
  <table>
    <tr>
      <td>
        <h2>Important Dates</h2>
        <ul>
          <li>Application Begin : 05/01/2027</li>
          <li>Last Date for Apply Online : 03/02/2027</li>
          <li>RRB Group D Exam Date : 15/05/2027</li>
        </ul>
      </td>
      <td>
        <h2>Application Fee</h2>
        <ul>
          <li>General / OBC / EWS : 500/-</li>
          <li>SC / ST / PH / EBC : 250/-</li>
        </ul>
      </td>
    </tr>
    <tr>
      <td colspan="2">
        <h3>Railway RRB Group D Notification CEN 10/2026 : Age Limit as on 01/01/2027</h3>
        <ul>
          <li>Minimum Age : 18 Years.</li>
          <li>Maximum Age : 36 Years. (Tentative)</li>
          <li>Age Relaxation As per Railway RRB Group D CEN 10/2026 Recruitment Rules.</li>
        </ul>
      </td>
    </tr>
  </table>
  <table>
    <tr><th>Post Name</th><th>Total Post</th><th>Eligibility Details</th></tr>
    <tr>
      <td>Railway Various Posts in Level 1 (Group D)</td>
      <td>35600</td>
      <td><ul><li>Class 10th / Matric from any recognized board.</li><li>Male: Lift 35kg weight 100m in 2 min.</li></ul></td>
    </tr>
  </table>
  <table>
    <tr><th>Post Name</th><th>General</th><th>OBC</th><th>EWS</th><th>SC</th><th>ST</th><th>Total Vacancy</th></tr>
    <tr><td>RRB Group D Various Post</td><td>Soon</td><td>Soon</td><td>Soon</td><td>Soon</td><td>Soon</td><td>35600</td></tr>
  </table>
  <table>
    <tr><td>Apply Online</td><td>Link Will Be Activate On 05/01/2027</td></tr>
    <tr><td>Download Notification</td><td>Link Will Be Activate Soon</td></tr>
    <tr><td>Sarkari Result Android App</td><td><a href="https://play.google.com/store">Download App</a></td></tr>
    <tr><td>Signature Resizer, PDF Compress</td><td><a href="https://sarkariresult.tools/">Tools</a></td></tr>
    <tr><td>Join Sarkari Result Channel</td><td><a href="https://t.me/SarkariResult2012">Telegram</a></td></tr>
    <tr><td>Official Website</td><td><a href="https://indianrailways.gov.in/">Indian Railways Official Website</a></td></tr>
  </table>
</body>
</html>`;

const MOCK_LIC_HFL_DETAIL = `<!doctype html>
<html>
<body>
  <table>
    <tr><td>Name Of Post :</td><td><h1>LIC Housing Finance Limited Junior Assistant Recruitment 2027 Apply Online for 16 Post</h1></td></tr>
    <tr><td>Post Date / Update :</td><td>26 December 2026 | 09:02 PM</td></tr>
    <tr><td>Short Information</td><td>LIC HFL has released Junior Assistant recruitment 2027 notification.</td></tr>
    <tr>
      <td>
        <h2>Important Dates</h2>
        <ul>
          <li>Application Begin : 26/12/2026</li>
          <li>Last Date for Apply Online : 10/01/2027</li>
          <li>Exam Date : As Per Schedule</li>
        </ul>
      </td>
      <td>
        <h2>Application Fee</h2>
        <ul>
          <li>General / OBC / EWS : 0/-</li>
        </ul>
      </td>
    </tr>
    <tr><td colspan="2"><b>LIC HFL Junior Assistant Notification 2027 : State Wise Vacancy Details</b></td></tr>
    <tr><th>State Name</th><th>City Name</th><th>Total Vacancy</th></tr>
    <tr><td>Andhra Pradesh</td><td>Rajahmundry</td><td>01</td></tr>
    <tr><td>Maharashtra</td><td>Pune</td><td>03</td></tr>
    <tr><td>How To Fill Form</td><td><a href="https://youtube.com/watch?v=123">Watch Video</a></td></tr>
    <tr><td>Apply Online</td><td><a href="https://online.lichousing.com/apply">Click Here</a></td></tr>
  </table>
</body>
</html>`;

describe("latest exam job parser", () => {
  test("parses Indian dates, headlines, retention expiry, and IST lifecycle states", () => {
    expect(parseIndianDateToIso("05/01/2027")).toBe("2027-01-05");
    expect(parseIndianDateToIso("03-02-2027")).toBe("2027-02-03");
    expect(cleanJobHeadline("SSC CGL Online Form 2027 for 14000 Post")).toBe(
      "SSC CGL 2027",
    );

    expect(
      computeLatestExamLifecycle(
        "2027-01-05",
        "2027-02-03",
        Date.parse("2026-12-28T12:00:00Z"),
      ),
    ).toBe("UPCOMING");
    expect(
      computeLatestExamLifecycle(
        "2026-12-01",
        "2026-12-31",
        Date.parse("2026-12-28T12:00:00Z"),
      ),
    ).toBe("CLOSING_SOON");
    expect(
      computeLatestExamLifecycle(
        "2026-11-01",
        "2026-12-01",
        Date.parse("2026-12-28T12:00:00Z"),
      ),
    ).toBe("CLOSED");

    const expExam = computeLatestExamExpiresAt({
      examDateIso: "2027-05-15",
      lastDateApply: "2027-02-03",
      postExamGraceDays: 15,
    });
    expect(expExam.toISOString().slice(0, 10)).toBe("2027-05-30");

    const expAwait = computeLatestExamExpiresAt({
      examDateIso: null,
      lastDateApply: "2027-01-10",
      awaitingExamGraceDays: 120,
    });
    expect(expAwait.toISOString().slice(0, 10)).toBe("2027-05-10");
  });

  test("extracts strictly top active ul items including /bank/, offline, and correction updates", () => {
    const html = `<main>
      <ul>
        <li><a href="https://www.sarkariresult.com/2027/rrb-group-d/">Railway RRB Group D CEN 10/2026 Online Form 2027 | Last Date : 03/02/2027</a></li>
        <li><a href="https://www.sarkariresult.com/bank/sbi-sco-rajbhasha-adhikari-dec26/">SBI SCO Rajbhasha Adhikari Online Form 2026 | Last Date : 20/12/2026</a></li>
        <li><a href="https://www.sarkariresult.com/2026/mdnl-offline/">MDNL Various Post Offline Form 2026 | Last Date : 08/01/2027</a></li>
        <li><a href="https://www.sarkariresult.com/2026/afcat-edit/">Indian Airforce AFCAT 01/2027 Edit / Correction Form | Last Date : 27/12/2026</a></li>
        <li><a href="https://www.sarkariresult.com/2026/ssc-cgl-key/">SSC CGL Answer Key 2026</a></li>
      </ul>
      <ul>
        <li><a href="https://www.sarkariresult.com/2021/old-archived-job/">Old Archived Recruitment Form 2021</a></li>
      </ul>
    </main>`;
    const list = parseLatestJobListingHtml(
      html,
      "https://www.sarkariresult.com/latestjob/",
    );
    expect(list).toHaveLength(4);
    expect(list.map((i) => i.detailUrl)).not.toContain(
      "https://www.sarkariresult.com/2021/old-archived-job/",
    );
    expect(list[3]?.isUpdateListing).toBe(true);
  });

  test("extracts structured RRB Group D fields, exam date, FAQs, and strips promos", () => {
    const parsed = parseLatestJobDetailHtml(
      MOCK_RRB_DETAIL,
      "https://www.sarkariresult.com/2027/rrb-group-d-cen-10-2026/",
    );
    expect(parsed.examBody).toBe("RRB");
    expect(parsed.advertisementNo).toContain("CEN 10/2026");
    expect(parsed.totalVacancies).toBe(35600);
    expect(parsed.applicationBeginAt).toBe("2027-01-05");
    expect(parsed.lastDateApply).toBe("2027-02-03");
    expect(parsed.examDateIso).toBe("2027-05-15");
    expect(parsed.publishedAtSource?.toISOString()).toBe(
      "2026-12-28T12:47:00.000Z",
    );
    expect(parsed.shortSummary).not.toMatch(/sarkari\s*result/i);
    expect(parsed.importantDates).toHaveLength(3);
    expect(parsed.applicationFees).toHaveLength(2);
    expect(parsed.ageLimit.asOnDate).toBe("01/01/2027");
    expect(parsed.vacancyRows).toHaveLength(1);
    expect(parsed.categoryVacancies).toHaveLength(1);
    expect(parsed.extraTables.length).toBeGreaterThanOrEqual(1);
    expect(parsed.faqs.length).toBeGreaterThanOrEqual(5);
    expect(parsed.contentSha256).toHaveLength(64);
    expect(parsed.officialLinks).toHaveLength(3);
    expect(parsed.officialLinks[0]?.url).toBeNull();
    expect(parsed.officialLinks[0]?.statusText).toBe("Activates 05/01/2027");
  });

  test("extracts LIC HFL State Wise Vacancy Details and classifies boards accurately", () => {
    const parsed = parseLatestJobDetailHtml(
      MOCK_LIC_HFL_DETAIL,
      "https://www.sarkariresult.com/2026/lic-hfl-junior-assistant-dec26/",
    );
    expect(parsed.examBody).toBe("LIC");
    expect(parsed.extraTables).toHaveLength(1);
    expect(parsed.extraTables[0]?.heading).toBe("State Wise Vacancy Details");
    expect(parsed.extraTables[0]?.rows).toHaveLength(2);
    expect(parsed.officialLinks).toHaveLength(1);
    expect(classifyNoticeBoard("SBI SCO Rajbhasha Adhikari", [])).toBe("SBI");
    expect(classifyNoticeBoard("UPPSC RO/ARO Pre 2026", [])).toBe("UPPSC");
    expect(classifyNoticeBoard("Indian Airforce AFCAT 01/2027", [])).toBe(
      "DEFENCE",
    );
    const faqs = generateFactualExamFaqs(parsed);
    expect(faqs.length).toBeGreaterThanOrEqual(4);
  });

  test("extracts filter facets, fixes glued Online headline, and checks age eligibility", () => {
    expect(
      cleanJobHeadline(
        "Delhi University DU Non Teaching Post Recruitment 2026Online Form",
      ),
    ).toBe("Delhi University DU Non Teaching Post Recruitment 2026");

    expect(
      classifyNoticeBoard("United India Insurance UIIC Assistant 2026", []),
    ).toBe("INSURANCE");
    expect(classifyNoticeBoard("Allahabad High Court UPHJS 2026", [])).toBe(
      "HIGH_COURT",
    );
    expect(
      classifyNoticeBoard("IOCL Mathura Refinery Apprentice 2026", []),
    ).toBe("PSU");

    const facets = extractLatestExamFilterFacets({
      title: "UP Police Constable & Special Educator 2026",
      examBody: "POLICE",
      vacancyRows: [
        {
          postName: "Constable",
          totalPost: "5000",
          eligibility: ["12th / Intermediate Pass or Bachelor Degree."],
        },
      ],
      applicationFees: [
        { label: "General / OBC / EWS", value: "0/-" },
        { label: "All Category Female", value: "0/-" },
      ],
      ageLimit: {
        asOnDate: "01/12/2026",
        minAge: "21 Years",
        maxAge: "30 Years",
        notes: [],
      },
    });
    expect(facets.qualifications).toContain("12TH");
    expect(facets.qualifications).toContain("GRADUATE");
    expect(facets.qualifications).toContain("TEACHING");
    expect(facets.hasZeroFee).toBe(true);
    expect(facets.femaleExempt).toBe(true);
    expect(facets.minAgeYears).toBe(21);
    expect(facets.maxAgeYears).toBe(30);
    expect(facets.stateTags).toContain("UP");

    expect(
      checkAgeEligibility({
        ageYears: 24,
        ageLimit: {
          asOnDate: "01/12/2026",
          minAge: "21 Years",
          maxAge: "30 Years",
          notes: [],
        },
      }).status,
    ).toBe("ELIGIBLE");
    expect(
      checkAgeEligibility({
        dobIso: "1990-01-01",
        ageLimit: {
          asOnDate: "01/12/2026",
          minAge: "21 Years",
          maxAge: "30 Years",
          notes: [],
        },
      }).status,
    ).toBe("ABOVE_MAX");
  });

  test("handles rowspan eligibility, Navy/NABARD board priority, offline mode, and display formatters", () => {
    expect(
      cleanJobHeadline(
        "Kasturba Gandhi Girls School Mainpuri Recruitment 2026 Apply",
      ),
    ).toBe("Kasturba Gandhi Girls School Mainpuri Recruitment 2026");

    expect(
      classifyNoticeBoard(
        "Indian Navy Short Service Commissions SSC Executive 2027",
        ["ssc.gov.in"],
      ),
    ).toBe("DEFENCE");
    expect(
      classifyNoticeBoard("NABARD Assistant Manager Grade A 2027", [
        "ibpsreg.ibps.in",
      ]),
    ).toBe("BANK");
    expect(
      classifyNoticeBoard("Kasturba Gandhi Girls School Mainpuri", []),
    ).toBe("STATE_SCHOOL");

    const rowspanHtml = `<table>
      <tr><th>Post Name</th><th>Total Post</th><th>Eligibility</th></tr>
      <tr><td>Assistant Cook (Sultananganj)</td><td>02</td><td rowspan="2"><ul><li>Class 8th Passed.</li><li>More Eligibility Details Read the Notification.</li></ul></td></tr>
      <tr><td>Assistant Cook (Ghiror)</td><td>01</td></tr>
    </table>`;
    const parsed = parseLatestJobDetailHtml(
      rowspanHtml,
      "https://www.sarkariresult.com/2026/kgbv-mainpuri/",
    );
    expect(parsed.vacancyRows).toHaveLength(2);
    expect(parsed.vacancyRows[0]?.eligibility).toEqual(["Class 8th Passed."]);
    expect(parsed.vacancyRows[1]?.eligibility).toEqual(["Class 8th Passed."]);

    expect(
      detectApplicationMode({
        importantDates: [
          { label: "Last Date for Apply Offline", value: "03/01/2027" },
        ],
      }),
    ).toBe("OFFLINE");
    expect(formatReadableNoticeDate("17/12/2026")).toBe("17 Dec 2026");
    expect(formatReadableNoticeDate("03/01/2027 (05:00 PM)")).toBe(
      "03 Jan 2027 · 5:00 PM",
    );
    expect(formatPostCount("01")).toBe("1 post");
    expect(formatPostCount("02")).toBe("2 posts");
    expect(
      formatBoardDisplayLabel("OTHER", ["UP"], "Kasturba Gandhi School"),
    ).toBe("UP School");
    expect(
      summarizeQualifications(["10TH", "12TH", "DIPLOMA", "POST_GRAD"]),
    ).toBe("10th – Post Grad");
  });
});
