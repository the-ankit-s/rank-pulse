import { describe, expect, test } from "bun:test";
import { normalizeTelegramChannelHandle } from "@repo/shared";
import {
  buildCanonicalExamKey,
  classifyDiscoveredExam,
  cleanExamTitle,
  detectDuplicateCycle,
  extractOfficialLinks,
  mergeOfficialLinks,
  slugifyExamTitle,
} from "../answer-keys/classifier";
import {
  parseDetailPageLinksHtml,
  parseSarkariAnswerKeyListingHtml,
  parseSarkariPostDate,
  parseSarkariRssFeedXml,
  parseTelegramChannelPreviewHtml,
} from "../sources/sources";

describe("exam discovery classifier & parsers", () => {
  test("normalizes Telegram channel URLs and @handles cleanly", () => {
    expect(
      normalizeTelegramChannelHandle("https://t.me/SarkariResult2012"),
    ).toBe("SarkariResult2012");
    expect(normalizeTelegramChannelHandle("@SarkariResult2012")).toBe(
      "SarkariResult2012",
    );
    expect(
      normalizeTelegramChannelHandle("https://t.me/s/SarkariResult2012/455"),
    ).toBe("SarkariResult2012");
    expect(normalizeTelegramChannelHandle("invalid handle!")).toBeNull();
  });

  test("cleans SEO noise and builds valid slugs", () => {
    expect(cleanExamTitle("SSC CGL Tier-I Answer Key 2026 - Out Now")).toBe(
      "SSC CGL Tier 1 2026",
    );
    expect(slugifyExamTitle("SSC Selection Post (Phase-XIV) 2026")).toBe(
      "ssc-selection-post-phase-xiv-2026",
    );
  });

  test("filters aggregator domains and retains official portal hosts", () => {
    const out = extractOfficialLinks([
      { label: "Join Telegram", url: "https://t.me/SarkariResult2012" },
      { label: "Home", url: "https://www.sarkariresult.com/" },
      {
        label: "Download Answer Key",
        url: "https://sscexams.cbexams.com/SicpoT12026/ViewCandResponse.aspx",
      },
      {
        label: "Official Website",
        url: "https://ssc.gov.in/",
      },
    ]);
    expect(out.detectedHosts).toEqual(["sscexams.cbexams.com", "ssc.gov.in"]);
    expect(out.officialLinks).toHaveLength(2);
  });

  test("classifies SSC CPO Eduquity and RRB NTPC accurately with verify flags", () => {
    const cpo = classifyDiscoveredExam({
      rawTitle: "SSC CPO Tier 1 Answer Key 2026 Out",
      links: [
        {
          label: "Response Sheet",
          url: "https://sscexams.cbexams.com/cpo2026/ViewCandResponse.aspx",
        },
      ],
      existingCycles: [],
    });
    expect(cpo.suggestedPayload.examBody).toBe("SSC");
    expect(cpo.suggestedPayload.regionType).toBe("STATES_36");
    expect(cpo.suggestedPayload.suggestedParserKey).toBe("ssc-eduquity");
    expect(cpo.suggestedPayload.markingScheme.rightMarks).toBe("1.00000");
    expect(cpo.suggestedPayload.confidence).toBe("HIGH");
    expect(cpo.suggestedPayload.verifyFlags).toContain("MARKING_SCHEME");

    const rrb = classifyDiscoveredExam({
      rawTitle: "RRB NTPC Graduate CBT-1 Answer Key 2026",
      links: [
        {
          label: "Login",
          url: "https://rrb.digialm.com/EForms/configuredHtml/login.html",
        },
      ],
      existingCycles: [],
    });
    expect(rrb.suggestedPayload.examBody).toBe("RRB");
    expect(rrb.suggestedPayload.regionType).toBe("RRB_ZONES_21");
    expect(rrb.suggestedPayload.suggestedParserKey).toBe("tcs-ion-rrb");
    expect(rrb.suggestedPayload.markingScheme.wrongMarks).toBe("0.33333");
    expect(rrb.suggestedPayload.challengeFeeInr).toBe(50);
  });

  test("detects duplicate cycles by exact slug and fuzzy token overlap", () => {
    const existing = [
      {
        id: "cycle-1",
        slug: "ssc-cpo-tier-1-2026",
        name: "SSC CPO Tier 1 (2026)",
      },
    ];
    expect(
      detectDuplicateCycle(
        "SSC CPO Tier 1 2026",
        "ssc-cpo-tier-1-2026",
        existing,
      ),
    ).toBe("cycle-1");
    expect(detectDuplicateCycle("SSC CPO 2026", "ssc-cpo-2026", existing)).toBe(
      "cycle-1",
    );
    expect(
      detectDuplicateCycle("RRB Group D 2026", "rrb-group-d-2026", existing),
    ).toBeNull();
  });

  test("parses Sarkari Result listing, detail links, and Telegram web preview HTML", () => {
    const listHtml = `
      <div id="post">
        <ul>
          <li><a href="/ssc/ssc-cgl-2026-answer-key/">SSC CGL Tier I Answer Key 2026</a></li>
          <li><a href="/about/">About Us</a></li>
        </ul>
      </div>
    `;
    const list = parseSarkariAnswerKeyListingHtml(
      listHtml,
      "https://www.sarkariresult.com/answerkey/",
    );
    expect(list).toHaveLength(1);
    expect(list[0]?.detailUrl).toBe(
      "https://www.sarkariresult.com/ssc/ssc-cgl-2026-answer-key/",
    );

    const detail = parseDetailPageLinksHtml(
      `<h1>SSC CGL 2026 Answer Key</h1><table><tr><td>Download Answer Key</td><td><a href="https://ssc.gov.in/key">Click Here</a></td></tr></table>`,
      "https://www.sarkariresult.com/ssc/ssc-cgl-2026-answer-key/",
    );
    expect(detail.title).toBe("SSC CGL 2026 Answer Key");
    expect(detail.links.some((l) => l.url === "https://ssc.gov.in/key")).toBe(
      true,
    );

    const tgHtml = `
      <div class="tgme_widget_message_wrap">
        <div class="tgme_widget_message" data-post="SarkariResult2012/991">
          <div class="tgme_widget_message_text">RRB Technician Answer Key &amp; Response Sheet 2026<br/><a href="https://rrb.digialm.com/test">Check Link</a></div>
          <time datetime="2026-12-28T10:00:00+00:00"></time>
        </div>
      </div>
    `;
    const tgItems = parseTelegramChannelPreviewHtml(
      tgHtml,
      "SarkariResult2012",
    );
    expect(tgItems).toHaveLength(1);
    expect(tgItems[0]?.rawTitle).toBe(
      "RRB Technician Answer Key & Response Sheet 2026",
    );
    expect(tgItems[0]?.sourceUrl).toBe("https://t.me/SarkariResult2012/991");
    expect(tgItems[0]?.links[0]?.url).toBe("https://rrb.digialm.com/test");
  });

  test("deduplicates official links by canonical URL/label and sorts PRIMARY first", () => {
    const out = extractOfficialLinks([
      {
        label: "Official Website SSC Official Website",
        url: "https://ssc.gov.in/",
      },
      {
        label: "Official Website",
        url: "https://www.ssc.gov.in/?utm_source=sarkari",
      },
      {
        label: "Download Notification Click Here",
        url: "https://ssc.gov.in/api/notice.pdf",
      },
      {
        label: "Download Final Answer Key Click Here",
        url: "https://sscexams.cbexams.com/Cht2026/loginnew.aspx",
      },
    ]);
    expect(out.officialLinks[0]?.category).toBe("PRIMARY");
    expect(out.officialLinks[0]?.label).toBe("Final Answer Key");
    const portalLinks = out.officialLinks.filter(
      (l) => l.category === "PORTAL",
    );
    expect(portalLinks).toHaveLength(1);
    expect(portalLinks[0]?.label).toBe("Official Website");

    const merged = mergeOfficialLinks(out.officialLinks, [
      {
        label: "Paper-I Mark",
        url: "https://ssc.gov.in/login",
        host: "ssc.gov.in",
        category: "PRIMARY",
      },
      {
        label: "Final Answer Key",
        url: "https://sscexams.cbexams.com/Cht2026/loginnew.aspx/",
        host: "sscexams.cbexams.com",
        category: "PRIMARY",
      },
    ]);
    expect(
      merged.officialLinks.filter((l) => l.host === "sscexams.cbexams.com"),
    ).toHaveLength(1);
  });

  test("builds matching canonical exam keys across Sarkari Web and Telegram", () => {
    const webKey = buildCanonicalExamKey(
      "SSC Combined Hindi Translators JHT Final Answer Key 2026",
    );
    const tgKey = buildCanonicalExamKey(
      "SSC Combined Hindi Translators JHT 2026 Final Answer Key & Paper-I Mark Released",
    );
    const rssKey = buildCanonicalExamKey(
      "SSC Combined Hindi Translators JHT Final Answer Key, Paper-I Mark 2026 for 84 Post",
    );
    expect(webKey).toBe(tgKey);
    expect(webKey).toBe(rssKey);
  });

  test("parses Sarkari RSS XML pubDate and detail Post Date in IST", () => {
    const rssXml = `<?xml version="1.0" encoding="UTF-8"?>
      <rss version="2.0"><channel>
        <item>
          <title>UP Head Master Exam City Details 2026</title>
          <link>https://www.sarkariresult.com/up-hm-city/</link>
          <pubDate>Mon, 28 Dec 2026 14:00:00 +0000</pubDate>
        </item>
        <item>
          <title>SSC Combined Hindi Translators JHT Final Answer Key 2026</title>
          <link>https://www.sarkariresult.com/ssc/ssc-jht-2026/</link>
          <pubDate>Mon, 28 Dec 2026 13:00:00 +0000</pubDate>
        </item>
      </channel></rss>`;
    const entries = parseSarkariRssFeedXml(rssXml);
    expect(entries).toHaveLength(1);
    expect(entries[0]?.publishedAtSource?.toISOString()).toBe(
      "2026-12-28T13:00:00.000Z",
    );
    expect(entries[0]?.sourceRank).toBe(0);

    const parsedDate = parseSarkariPostDate(
      "<html><body><table><tr><td>Post Date / Update: 28 December 2026 | 06:34 PM</td></tr></table></body></html>",
    );
    expect(parsedDate?.toISOString()).toBe("2026-12-28T13:04:00.000Z");
  });
});
