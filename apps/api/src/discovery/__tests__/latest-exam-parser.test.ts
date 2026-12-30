import { describe, expect, test } from "bun:test";
import {
  checkAgeEligibility,
  computeLatestExamExpiresAt,
  computeLatestExamLifecycle,
  detectApplicationMode,
  extractAdmitCardInfo,
  extractExamScheduleInfo,
  extractLatestExamFilterFacets,
  extractResultInfo,
  formatAdmitCardDateValue,
  formatBoardDisplayLabel,
  formatExamDateRangeDisplay,
  formatPostCount,
  formatReadableNoticeDate,
  generateFactualExamFaqs,
  LATEST_EXAMS_SETTINGS_PRESETS,
  latestExamBulkActionSchema,
  matchLatestExamsPreset,
  parseFlexibleNoticeDateToIso,
  summarizeQualifications,
} from "@repo/shared";
import {
  classifyNoticeBoard,
  cleanJobHeadline,
  parseIndianDateToIso,
  parseLatestJobDetailHtml,
  parseLatestJobListingHtml,
} from "../latest-exams/parser";
import { isNoiseUpdateNote } from "../latest-exams/queries";
import {
  buildFreshListingUrl,
  buildUpdateNote,
  isLikelyListingYearTypo,
} from "../latest-exams/sync";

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

  test("validates bulk action schema and matches Latest Exams presets", () => {
    expect(
      latestExamBulkActionSchema.safeParse({
        ids: ["00000000-0000-4000-8000-000000000101"],
        action: "HIDE",
      }).success,
    ).toBe(true);
    expect(
      latestExamBulkActionSchema.safeParse({ ids: [], action: "DELETE" })
        .success,
    ).toBe(false);
    expect(
      latestExamBulkActionSchema.safeParse({
        ids: ["not-a-uuid"],
        action: "PUBLISH",
      }).success,
    ).toBe(false);

    for (const preset of LATEST_EXAMS_SETTINGS_PRESETS) {
      expect(matchLatestExamsPreset(preset.values)).toBe(preset.key);
    }
    const balanced = LATEST_EXAMS_SETTINGS_PRESETS[0];
    expect(balanced).toBeDefined();
    if (balanced) {
      expect(
        matchLatestExamsPreset({ ...balanced.values, topListIntervalHours: 5 }),
      ).toBe("CUSTOM");
    }
  });

  test("buildUpdateNote ignores cosmetic diffs and formats material updates cleanly", () => {
    const base = {
      examDateIso: null as string | null,
      lastDateApply: "2027-01-10",
      applicationBeginAt: "2026-12-20",
      totalVacancies: 100,
      officialLinks: [
        {
          label: "Apply Online",
          url: null as string | null,
          host: null as string | null,
          statusText: "Coming soon",
          kind: "APPLY" as const,
        },
      ],
    };

    // Cosmetic change -> not material (never updates lastSourceUpdateAt or pushes down new exams)
    expect(buildUpdateNote(base, base)).toEqual({
      note: null,
      isMaterial: false,
    });
    expect(isNoiseUpdateNote("Breakdown tables added")).toBe(true);
    expect(isNoiseUpdateNote("Notice details refreshed from source")).toBe(
      true,
    );
    expect(isNoiseUpdateNote("Exam date announced: 20 Jan 2027")).toBe(false);

    // Material change -> readable dates & apply link activation
    const material = buildUpdateNote(base, {
      ...base,
      examDateIso: "2027-02-15",
      lastDateApply: "2027-01-20",
      officialLinks: [
        {
          label: "Apply Online",
          url: "https://ssc.gov.in/apply",
          host: "ssc.gov.in",
          statusText: null,
          kind: "APPLY",
        },
      ],
    });
    expect(material.isMaterial).toBe(true);
    expect(material.note).toContain("Exam date announced: 15 Feb 2027");
    expect(material.note).toContain("Last date extended to 20 Jan 2027");
  });

  test("extracts admit card statuses, formats placeholder dates, classifies ADMIT_CARD links, and detects material updates", () => {
    expect(
      extractAdmitCardInfo({
        importantDates: [
          { label: "Admit Card Available", value: "28/01/2027" },
        ],
        officialLinks: [
          {
            label: "Download Admit Card",
            url: "https://mppsc.mp.gov.in/admit-card",
            host: "mppsc.mp.gov.in",
            statusText: null,
            kind: "ADMIT_CARD",
          },
        ],
      }),
    ).toEqual({
      status: "LIVE_LINK",
      displayDate: "28 Jan 2027",
      isoDate: "2027-01-28",
      rawText: "28/01/2027",
      url: "https://mppsc.mp.gov.in/admit-card",
      host: "mppsc.mp.gov.in",
    });

    expect(
      extractAdmitCardInfo({
        importantDates: [
          { label: "Admit Card Available", value: "28/01/2027" },
        ],
        officialLinks: [],
      }),
    ).toEqual({
      status: "DATED",
      displayDate: "28 Jan 2027",
      isoDate: "2027-01-28",
      rawText: "28/01/2027",
      url: null,
      host: null,
    });

    expect(
      extractAdmitCardInfo({
        importantDates: [
          { label: "Admit Card Available", value: "10 Days Before Exam" },
        ],
        officialLinks: [],
      }),
    ).toEqual({
      status: "RELATIVE",
      displayDate: null,
      isoDate: null,
      rawText: "10 Days Before Exam",
      url: null,
      host: null,
    });

    expect(
      extractAdmitCardInfo({
        importantDates: [
          { label: "Admit Card Available", value: "Before Exam." },
        ],
        officialLinks: [],
      }).status,
    ).toBe("PLACEHOLDER");

    expect(
      extractAdmitCardInfo({
        importantDates: [
          { label: "Admit Card Available", value: "As Per schedule." },
        ],
        officialLinks: [],
      }).status,
    ).toBe("PLACEHOLDER");

    expect(
      extractAdmitCardInfo({
        importantDates: [{ label: "Application Begin", value: "05/01/2027" }],
        officialLinks: [],
      }).status,
    ).toBe("NONE");

    expect(formatAdmitCardDateValue("Before Exam.")).toBe("Before Exam (soon)");
    expect(formatAdmitCardDateValue("As per Schedule.")).toBe(
      "As per schedule (soon)",
    );
    expect(formatAdmitCardDateValue("28/01/2027")).toBe("28 Jan 2027");
    expect(formatAdmitCardDateValue("")).toBe("Soon (will be updated)");

    const admitHtml = `<html><body><table>
      <tr><td>Name Of Post :</td><td><h1>MPPSC Pre Recruitment 2027</h1></td></tr>
      <tr><td><h2>Important Dates</h2><ul><li>Admit Card Available : 28/01/2027</li></ul></td></tr>
      <tr><td>Download Admit Card</td><td><a href="https://mppsc.mp.gov.in/admit">Click Here</a></td></tr>
    </table></body></html>`;
    const parsedAdmit = parseLatestJobDetailHtml(
      admitHtml,
      "https://www.sarkariresult.com/2027/mppsc-pre/",
    );
    expect(parsedAdmit.officialLinks).toHaveLength(1);
    expect(parsedAdmit.officialLinks[0]?.kind).toBe("ADMIT_CARD");
    expect(parsedAdmit.officialLinks[0]?.host).toBe("mppsc.mp.gov.in");

    const before = {
      examDateIso: null as string | null,
      lastDateApply: "2027-01-20",
      applicationBeginAt: null as string | null,
      totalVacancies: 50,
      importantDates: [
        { label: "Admit Card Available", value: "Before Exam." },
      ],
      officialLinks: [],
    };
    expect(
      buildUpdateNote(before, {
        ...before,
        importantDates: [
          { label: "Admit Card Available", value: "As Per Schedule" },
        ],
      }),
    ).toEqual({ note: null, isMaterial: false });

    expect(
      buildUpdateNote(before, {
        ...before,
        importantDates: [
          { label: "Admit Card Available", value: "28/01/2027" },
        ],
      }),
    ).toEqual({ note: "Admit card: 28 Jan 2027", isMaterial: true });

    expect(
      buildUpdateNote(before, {
        ...before,
        importantDates: [
          { label: "Admit Card Available", value: "28/01/2027" },
        ],
        officialLinks: [
          {
            label: "Download Admit Card",
            url: "https://mppsc.mp.gov.in/admit",
            host: "mppsc.mp.gov.in",
            statusText: null,
            kind: "ADMIT_CARD",
          },
        ],
      }),
    ).toEqual({ note: "Admit card link is now live", isMaterial: true });
  });

  test("cache-busts listing sync URLs and catches Dec->Jan year-rollover listing typos", () => {
    expect(
      buildFreshListingUrl(
        "https://www.sarkariresult.com/latestjob/",
        1798548000000,
      ),
    ).toBe("https://www.sarkariresult.com/latestjob/?_=1798548000000");

    // Listing headline mistakenly says 2026/2025 for a Dec 2026 recruitment
    expect(
      isLikelyListingYearTypo(
        "2026-01-27",
        "https://www.sarkariresult.com/2026/hprca-afg-dec-2026/",
        "2026-12-29",
      ),
    ).toBe(true);
    expect(
      isLikelyListingYearTypo(
        "2025-12-25",
        "https://www.sarkariresult.com/2026/iffco-management-trainee-dec26/",
        "2026-12-29",
      ),
    ).toBe(true);
    // Genuine old archive URL or recent normal closure is NOT flagged
    expect(
      isLikelyListingYearTypo(
        "2026-01-27",
        "https://www.sarkariresult.com/2025/old-job/",
        "2026-12-29",
      ),
    ).toBe(false);
    expect(
      isLikelyListingYearTypo(
        "2026-09-15",
        "https://www.sarkariresult.com/2026/closed-job/",
        "2026-12-29",
      ),
    ).toBe(false);
  });

  test("parses textual exam dates/ranges, prefers Mains admit card, and extracts Result/Score Card links", () => {
    expect(parseFlexibleNoticeDateToIso("10 – 11 October 2026")).toBe(
      "2026-10-10",
    );
    expect(parseFlexibleNoticeDateToIso("26-27 February 2027")).toBe(
      "2027-02-26",
    );
    expect(parseFlexibleNoticeDateToIso("25 January 2027")).toBe("2027-01-25");
    expect(parseFlexibleNoticeDateToIso("December 2026")).toBeNull();
    expect(parseFlexibleNoticeDateToIso("As Per Schedule")).toBeNull();

    expect(formatExamDateRangeDisplay("10 – 11 October 2026")).toBe(
      "10–11 Oct 2026",
    );
    expect(formatExamDateRangeDisplay("26-27 February 2027")).toBe(
      "26–27 Feb 2027",
    );
    expect(formatExamDateRangeDisplay("December 2026")).toBe("Dec 2026");
    expect(formatExamDateRangeDisplay("January / February 2027")).toBe(
      "Jan / Feb 2027",
    );

    const schedule = extractExamScheduleInfo({
      importantDates: [
        { label: "Online Pre Exam Date", value: "10 – 11 October 2026" },
        { label: "Mains Exam Date", value: "December 2026" },
      ],
      examDateIso: null,
    });
    expect(schedule).toEqual({
      label: "Pre Exam",
      displayDate: "10–11 Oct 2026",
      isoDate: "2026-10-10",
      endIsoDate: "2026-10-11",
      hasConcreteDate: true,
      mainsDisplayDate: "Dec 2026",
      mainsIsoDate: null,
    });

    const admit = extractAdmitCardInfo({
      importantDates: [
        { label: "Pre Admit Card Available", value: "01/10/2026" },
        { label: "Mains Admit Card Available", value: "19/12/2026" },
      ],
      officialLinks: [],
    });
    expect(admit.status).toBe("DATED");
    expect(admit.displayDate).toBe("19 Dec 2026");

    const resultInfo = extractResultInfo({
      importantDates: [
        { label: "Pre Result Available", value: "17/12/2026" },
        { label: "Prelims Score Card Available", value: "23/12/2026" },
      ],
      officialLinks: [
        {
          label: "Download Prelims Result / Score Card",
          url: "https://ibpsreg.ibps.in/scorecard",
          host: "ibpsreg.ibps.in",
          statusText: null,
          kind: "SCORE_CARD",
        },
      ],
    });
    expect(resultInfo.status).toBe("LIVE_LINK");
    expect(resultInfo.label).toBe("Score Card");
    expect(resultInfo.displayDate).toBe("23 Dec 2026");

    const html = `<html><body><table>
      <tr><td>Name Of Post :</td><td><h1>IBPS Clerk CRP XVI 2026</h1></td></tr>
      <tr><td><h2>Important Dates</h2><ul>
        <li>Online Pre Exam Date : 10 – 11 October 2026</li>
        <li>Pre Result Available : 17/12/2026</li>
        <li>Mains Exam Date : December 2026</li>
        <li>Mains Admit Card Available : 19/12/2026</li>
        <li>Prelims Score Card Available : 23/12/2026</li>
      </ul></td></tr>
      <tr><td>Download Prelims Result / Score Card</td><td><a href="https://ibpsreg.ibps.in/scorecard">Click Here</a></td></tr>
      <tr><td>Download Pre Result</td><td><a href="https://ibpsreg.ibps.in/preresult">Click Here</a></td></tr>
    </table></body></html>`;
    const parsed = parseLatestJobDetailHtml(
      html,
      "https://www.sarkariresult.com/2026/ibps-clerk-16th-august26/",
    );
    expect(parsed.examDateIso).toBe("2026-10-10");
    expect(parsed.officialLinks.map((l) => l.kind)).toEqual([
      "SCORE_CARD",
      "RESULT",
    ]);
    const examFaq = parsed.faqs.find((f) =>
      f.question.toLowerCase().includes("exam date"),
    );
    expect(examFaq?.answer).toContain("10–11 Oct 2026");
    expect(examFaq?.answer).toContain("Dec 2026");
  });
});
