export type MockDiscoveryMode = "normal" | "blocked" | "ratelimit" | "captcha";

export interface MockSarkariDetailFixture {
  slug: string;
  title: string;
  officialLinks: Array<{ label: string; url: string }>;
}

const CAPTCHA_HTML = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Just a moment...</title></head>
<body>
  <div id="cf-challenge-running">
    <h1>Verify you are human</h1>
    <div class="cf-turnstile" data-sitekey="mock-turnstile"></div>
    <script src="/cdn-cgi/challenge-platform/h/g/orchestrate/chl_page/v1"></script>
  </div>
</body>
</html>`;

export const MOCK_SARKARI_DETAILS: MockSarkariDetailFixture[] = [
  {
    slug: "ssc-cpo-tier-1-answer-key-2026",
    title: "SSC CPO Tier 1 Answer Key 2026",
    officialLinks: [
      {
        label: "Download Response Sheet (Eduquity)",
        url: "https://sscexams.cbexams.com/SicpoT12026/ViewCandResponse.aspx",
      },
      { label: "SSC Official Portal", url: "https://ssc.gov.in/" },
    ],
  },
  {
    slug: "rrb-ntpc-cbt-1-answer-key-2026",
    title: "RRB NTPC Graduate CBT-1 Answer Key 2026",
    officialLinks: [
      {
        label: "Download Answer Key (TCS iON)",
        url: "https://rrb.digialm.com/EForms/configuredHtml/2207/91234/login.html",
      },
      { label: "RRB Apply Portal", url: "https://www.rrbapply.gov.in/" },
    ],
  },
  {
    slug: "ssc-cgl-tier-1-answer-key-2026",
    title: "SSC CGL Tier 1 Answer Key 2026",
    officialLinks: [
      {
        label: "Challenge Answer Key",
        url: "https://ssc.digialm.com/per/g27/pub/2207/ASM/WebPortal/1/index.html",
      },
      {
        label: "Official Notice PDF",
        url: "https://ssc.gov.in/notice-cgl-2026.pdf",
      },
    ],
  },
  {
    slug: "ibps-po-prelims-response-sheet-2026",
    title: "IBPS PO Prelims Response Sheet 2026",
    officialLinks: [
      { label: "Check Response Sheet", url: "https://www.ibps.in/" },
    ],
  },
  {
    slug: "upprpb-constable-answer-key-2026",
    title: "UPPRPB UP Police Constable Answer Key 2026",
    officialLinks: [
      { label: "Objection Link", url: "https://uppbpb.gov.in/answer-key-2026" },
    ],
  },
  {
    slug: "ssc-chsl-tier-1-answer-key-2026",
    title: "SSC CHSL Tier 1 Answer Key 2026 (Item 6 — Should NOT be fetched)",
    officialLinks: [
      {
        label: "Download Key",
        url: "https://sscexams.cbexams.com/chsl2026/ViewCandResponse.aspx",
      },
    ],
  },
  {
    slug: "rrb-group-d-answer-key-2026",
    title: "RRB Group D Answer Key 2026 (Item 7 — Should NOT be fetched)",
    officialLinks: [
      { label: "Login", url: "https://rrb.digialm.com/groupd-2026" },
    ],
  },
];

const EXTRA_MATCHING_TITLES = [
  "SSC MTS Havaldar Answer Key 2026",
  "SSC GD Constable Provisional Answer Key 2026",
  "SSC Selection Post Phase-XIV Answer Key 2026",
  "SSC Stenographer Grade C & D Question Paper 2026",
  "SSC JE Paper-I Response Sheet 2026",
  "SSC Combined Hindi Translators JHT Final Answer Key 2026",
  "RRB ALP CBT-1 Answer Key 2026",
  "RRB Technician Grade-I Answer Key 2026",
  "RRB JE CBT-1 Response Sheet 2026",
  "RPF Constable Answer Key 2026",
  "RPF Sub Inspector Question Paper 2026",
  "SBI PO Prelims Answer Key 2026",
  "SBI Clerk Mains Response Sheet 2026",
  "IBPS Clerk Prelims Answer Key 2026",
  "IBPS RRB PO Answer Key 2026",
  "UPSSSC PET Official Answer Key 2026",
  "UPSSSC Junior Assistant Answer Key 2026",
  "UPPSC PCS Prelims Answer Key 2026",
  "BPSC 71st CCE Provisional Answer Key 2026",
  "RPSC RAS Prelims Answer Key 2026",
  "MPPSC State Service Answer Key 2026",
  "MPSC Rajyaseva Answer Key 2026",
  "WBPSC Clerkship Response Sheet 2026",
  "KPSC KAS Answer Key 2026",
  "TNPSC Group 4 Answer Key 2026",
  "HSSC CET Answer Key 2026",
  "DSSSB PRT Response Sheet 2026",
  "NTA UGC NET December Answer Key 2026",
  "CTET January Question Paper & Answer Key 2026",
  "UPTET Paper 1 Answer Key 2026",
  "HTET PGT Response Sheet 2026",
  "REET Level 2 Answer Key 2026",
  "UPESSC TGT Answer Key 2026",
  "NDA 1 Official Answer Key 2026",
  "CDS 1 Question Paper 2026",
];

const SARKARI_DECOY_TITLES = [
  { href: "/about/", title: "About Sarkari Result" },
  { href: "/admitcard/", title: "SSC CGL Admit Card 2026" },
  { href: "/result/", title: "IBPS PO Final Result 2026" },
  { href: "/syllabus/", title: "RRB NTPC Syllabus 2026" },
  { href: "/contact/", title: "Contact Us" },
  { href: "/privacy/", title: "Privacy Policy" },
];

export function renderMockSarkariListingHtml(
  origin: string,
  mode: MockDiscoveryMode = "normal",
): { status: number; html: string } {
  if (mode === "blocked") {
    return {
      status: 403,
      html: "<!doctype html><html><body><h1>403 Forbidden</h1></body></html>",
    };
  }
  if (mode === "ratelimit") {
    return {
      status: 429,
      html: "<!doctype html><html><body><h1>429 Too Many Requests</h1></body></html>",
    };
  }
  if (mode === "captcha") {
    return { status: 200, html: CAPTCHA_HTML };
  }

  const detailLis = MOCK_SARKARI_DETAILS.map(
    (d) =>
      `<li><a href="${origin}/__discovery/sarkari/detail/${d.slug}">${d.title}</a></li>`,
  );
  const extraLis = EXTRA_MATCHING_TITLES.map(
    (title, idx) =>
      `<li><a href="${origin}/__discovery/sarkari/detail/extra-${idx + 8}">${title}</a></li>`,
  );
  const decoyLis = SARKARI_DECOY_TITLES.map(
    (d) => `<li><a href="${origin}${d.href}">${d.title}</a></li>`,
  );

  // Realistic ~248 KB padding matching live sarkariresult.com/answerkey/ footprint.
  const baseHtml = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Mock Answer Key - SARKARI RESULT</title></head>
<body>
  <main id="post">
    <h1>Answer Key 2026 (Mock Fixture — 42 matching, 6 decoys)</h1>
    <ul>
      ${decoyLis.slice(0, 3).join("\n      ")}
      ${detailLis.join("\n      ")}
      ${extraLis.join("\n      ")}
      ${decoyLis.slice(3).join("\n      ")}
    </ul>
  </main>
  <!--PADDING-->
</body>
</html>`;

  const targetBytes = 248_700;
  const remaining = Math.max(0, targetBytes - baseHtml.length);
  const chunk =
    '<div class="sr-layout-spacer" style="display:none">Archive row placeholder</div>\n';
  const padding =
    remaining > 0 ? chunk.repeat(Math.floor(remaining / chunk.length)) : "";
  return {
    status: 200,
    html: baseHtml.replace("<!--PADDING-->", padding),
  };
}

export function renderMockSarkariDetailHtml(slug: string): string {
  const fixture = MOCK_SARKARI_DETAILS.find((d) => d.slug === slug);
  const title = fixture?.title ?? `Mock Exam Answer Key (${slug})`;
  const officialRows = (
    fixture?.officialLinks ?? [
      { label: "Official Portal", url: "https://ssc.gov.in/" },
    ]
  )
    .map(
      (lnk) =>
        `<tr><td>${lnk.label}</td><td><a href="${lnk.url}">Click Here</a></td></tr>`,
    )
    .join("\n");

  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>${title}</title></head>
<body>
  <h1>${title}</h1>
  <table>
    ${officialRows}
    <tr><td>Join Telegram</td><td><a href="https://t.me/SarkariResult2012">Click Here</a></td></tr>
    <tr><td>Home</td><td><a href="https://www.sarkariresult.com/">Sarkari Result</a></td></tr>
    <tr><td>Video Guide</td><td><a href="https://youtube.com/@mock">Watch</a></td></tr>
    <tr><td>Short Link</td><td><a href="https://bit.ly/mock-key">Open</a></td></tr>
  </table>
</body>
</html>`;
}

export function renderMockTelegramPreviewHtml(
  handle: string,
  mode: MockDiscoveryMode = "normal",
): { status: number; html: string } {
  if (mode === "blocked") {
    return {
      status: 403,
      html: "<!doctype html><html><body><h1>403 Forbidden</h1></body></html>",
    };
  }
  if (mode === "ratelimit") {
    return {
      status: 429,
      html: "<!doctype html><html><body><h1>429 Too Many Requests</h1></body></html>",
    };
  }
  if (mode === "captcha") {
    return { status: 200, html: CAPTCHA_HTML };
  }

  const matchingPosts: Array<{
    postId: number;
    htmlText: string;
    datetime: string;
  }> = [
    {
      postId: 1001,
      htmlText:
        'SSC Combined Hindi Translators JHT 2026 Final Answer Key &amp; Paper-I Mark Released<br/>Official: <a href="https://ssc.gov.in/jht-2026">ssc.gov.in</a> | Eduquity: <a href="https://sscexams.cbexams.com/jht2026/ViewCandResponse.aspx">Response Sheet</a> | <a href="https://t.me/SarkariResult2012">Join Channel</a>',
      datetime: "2026-12-28T10:15:00+00:00",
    },
    {
      postId: 1002,
      htmlText:
        'UP TGT Answer Key 2026 &amp; Response Sheet Download | &quot;Provisional&quot; PDF &#39;Out&#39;<br/><a href="https://upsessb.gov.in/tgt-2026">Download Link</a> | <a href="https://youtube.com/@mock">Video</a>',
      datetime: "2026-12-28T09:40:00+00:00",
    },
    {
      postId: 1003,
      htmlText:
        'RRB NTPC &lt;Tier-1&gt; Answer Key &amp; Objection Tracker 2026<br/><a href="https://rrb.digialm.com/ntpc2026">Check Answer Key</a> | <a href="https://bit.ly/ignore-me">Promo</a>',
      datetime: "2026-12-28T09:10:00+00:00",
    },
  ];

  // Fill to 32 matching posts so the 30-post cap is verified (posts 1031 & 1032 dropped).
  for (let i = 4; i <= 32; i++) {
    const board = i % 2 === 0 ? "SSC" : "RRB";
    const host =
      board === "SSC"
        ? `https://ssc.digialm.com/mock-${i}`
        : `https://rrb.digialm.com/mock-${i}`;
    matchingPosts.push({
      postId: 1000 + i,
      htmlText: `${board} Exam #${i} Answer Key &amp; Response Sheet 2026<br/><a href="${host}">Official Login</a>`,
      datetime: `2026-12-27T${String(Math.min(23, Math.floor(i / 2))).padStart(2, "0")}:00:00+00:00`,
    });
  }

  const decoyPosts = [
    "SSC CGL Admit Card 2026 Released",
    "Join Our Official Telegram Channel for Daily Updates",
    "IBPS Clerk Final Result 2026 Declared",
    "Railway 35,600 Vacancy Notification PDF Out",
    "UP Police Physical Exam Date Announced",
  ].map((text, idx) => ({
    postId: 900 + idx,
    htmlText: `${text}<br/><a href="https://www.sarkariresult.com/">More Info</a>`,
    datetime: "2026-12-26T08:00:00+00:00",
  }));

  const wraps = [
    ...decoyPosts.slice(0, 2),
    ...matchingPosts,
    ...decoyPosts.slice(2),
  ].map(
    (p) => `
    <div class="tgme_widget_message_wrap">
      <div class="tgme_widget_message" data-post="${handle}/${p.postId}">
        <div class="tgme_widget_message_text">${p.htmlText}</div>
        <time datetime="${p.datetime}"></time>
      </div>
    </div>`,
  );

  // Realistic ~144 KB padding matching live t.me/s/SarkariResult2012 footprint.
  const baseHtml = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Telegram: Contact @${handle}</title></head>
<body>
  <section class="tgme_channel_history">
    ${wraps.join("\n")}
  </section>
  <!--PADDING-->
</body>
</html>`;

  const targetBytes = 144_433;
  const remaining = Math.max(0, targetBytes - baseHtml.length);
  const chunk =
    '<div class="tgme_widget_meta_pad" style="display:none">Telegram layout markup spacer</div>\n';
  const padding =
    remaining > 0 ? chunk.repeat(Math.floor(remaining / chunk.length)) : "";
  return {
    status: 200,
    html: baseHtml.replace("<!--PADDING-->", padding),
  };
}

export function renderMockManualResponse(caseKey: string): {
  status: number;
  html: string;
} {
  if (caseKey === "blocked") {
    return {
      status: 403,
      html: "<!doctype html><html><body><h1>403 Forbidden — Portal Blocks Automated Reads</h1></body></html>",
    };
  }
  if (caseKey === "captcha") {
    return { status: 200, html: CAPTCHA_HTML };
  }
  if (caseKey === "sarkari-ok") {
    return {
      status: 200,
      html: renderMockSarkariDetailHtml("rrb-ntpc-cbt-1-answer-key-2026"),
    };
  }
  return {
    status: 200,
    html: `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>SSC Selection Post Phase-XIV Answer Key 2026</title></head>
<body>
  <h1>SSC Selection Post Phase-XIV Answer Key 2026</h1>
  <table>
    <tr><td>Download Response Sheet</td><td><a href="https://sscexams.cbexams.com/phase14/ViewCandResponse.aspx">Click Here</a></td></tr>
    <tr><td>Official Website</td><td><a href="https://ssc.gov.in/">SSC Portal</a></td></tr>
    <tr><td>Telegram</td><td><a href="https://t.me/SarkariResult2012">Ignore</a></td></tr>
  </table>
</body>
</html>`,
  };
}
