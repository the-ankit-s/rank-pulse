import type {
  DiscoveryOfficialLink,
  DiscoverySuggestedPayload,
  PaperLanguage,
  RegionType,
} from "@repo/shared";

const AGGREGATOR_HOST_SUFFIXES = [
  "sarkariresult.com",
  "sarkariresult.tools",
  "sarkariresults.org.in",
  "t.me",
  "telegram.me",
  "telegram.org",
  "youtube.com",
  "youtu.be",
  "whatsapp.com",
  "instagram.com",
  "facebook.com",
  "twitter.com",
  "x.com",
  "play.google.com",
  "itunes.apple.com",
  "apps.apple.com",
  "t.co",
  "bit.ly",
  "tinyurl.com",
  "google.com",
];

function isAggregatorHost(host: string): boolean {
  const lower = host.toLowerCase().replace(/^www\./, "");
  return AGGREGATOR_HOST_SUFFIXES.some(
    (suffix) => lower === suffix || lower.endsWith(`.${suffix}`),
  );
}

export function isOfficialPortalHost(host: string): boolean {
  const lower = host.toLowerCase().replace(/^www\./, "");
  if (!lower || isAggregatorHost(lower)) return false;
  return (
    lower.endsWith(".gov.in") ||
    lower.endsWith(".nic.in") ||
    lower.endsWith(".digialm.com") ||
    lower.endsWith(".cbexams.com") ||
    lower.endsWith(".onlineregistrationform.org") ||
    lower.endsWith(".ibps.in") ||
    lower.endsWith(".rrbapply.gov.in") ||
    lower.endsWith(".rrbcdg.gov.in") ||
    lower.endsWith(".ssc.gov.in") ||
    lower.endsWith(".ssc.nic.in")
  );
}

export function canonicalizeOfficialUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return null;
    }
    parsed.protocol = "https:";
    parsed.hostname = parsed.hostname.toLowerCase().replace(/^www\./, "");
    parsed.hash = "";
    for (const key of [...parsed.searchParams.keys()]) {
      if (/^(?:utm_|fbclid|gclid|ref|source)/i.test(key)) {
        parsed.searchParams.delete(key);
      }
    }
    let out = parsed.toString();
    if (parsed.pathname !== "/" && out.endsWith("/")) {
      out = out.slice(0, -1);
    }
    return out;
  } catch {
    return null;
  }
}

function cleanOfficialLinkLabel(
  rawLabel: string,
  host: string,
  pathname: string,
): string {
  const label = rawLabel
    .replace(/\s+/g, " ")
    .replace(/\b(?:click\s+here|here|open|link|view)\b/gi, "")
    .replace(/^\s*(?:download|check)\s+/i, "")
    .replace(/\s*[-–—|:]+\s*$/g, "")
    .replace(/^\s*[-–—|:]+\s*/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();

  if (/official\s+website/i.test(label)) {
    return "Official Website";
  }
  if (!label || label.length < 3 || /^https?:\/\//i.test(label)) {
    if (!pathname || pathname === "/") return "Official Website";
    const seg = pathname.split("/").filter(Boolean).pop() ?? host;
    return seg.replace(/\.(?:aspx|html|php|pdf)$/i, "").slice(0, 48);
  }
  return label.slice(0, 48).trim();
}

function classifyOfficialLinkCategory(
  label: string,
  url: string,
): NonNullable<DiscoveryOfficialLink["category"]> {
  const combined = `${label} ${url}`.toLowerCase();
  let pathname = "/";
  try {
    pathname = new URL(url).pathname;
  } catch {
    // ignore
  }
  if (
    /answer\s*key|response\s*sheet|question\s*paper|objection|challenge|paper[-\s]*[ivx12]*\s*mark|score\s*card|cbexams\.com|digialm\.com|\/login\b/i.test(
      combined,
    )
  ) {
    if (
      /writeup|notice|cutoff/i.test(label) &&
      !/cbexams|digialm|\/login/i.test(url)
    ) {
      return "NOTICE";
    }
    return "PRIMARY";
  }
  if (pathname === "/" || /^official\s+website$/i.test(label)) {
    return "PORTAL";
  }
  if (
    /notice|writeup|cutoff|result|exam\s+city|notification|adv/i.test(combined)
  ) {
    return "NOTICE";
  }
  return "OTHER";
}

function linkSortWeight(link: DiscoveryOfficialLink): number {
  const cat =
    link.category ?? classifyOfficialLinkCategory(link.label, link.url);
  if (cat === "PRIMARY") return 0;
  if (
    cat === "NOTICE" &&
    /answer\s*key|response\s*sheet|objection|challenge/i.test(link.label)
  ) {
    return 1;
  }
  if (cat === "PORTAL") return 2;
  if (cat === "NOTICE") return 3;
  return 4;
}

function finalizeOfficialLinks(candidates: DiscoveryOfficialLink[]): {
  officialLinks: DiscoveryOfficialLink[];
  detectedHosts: string[];
} {
  const seenUrls = new Set<string>();
  const seenHostLabels = new Set<string>();
  const seenPortals = new Set<string>();
  const hostSet = new Set<string>();
  const deduped: DiscoveryOfficialLink[] = [];

  const sorted = [...candidates].sort(
    (a, b) => linkSortWeight(a) - linkSortWeight(b),
  );

  for (const item of sorted) {
    const canonical = canonicalizeOfficialUrl(item.url);
    if (!canonical || seenUrls.has(canonical)) continue;
    let parsed: URL;
    try {
      parsed = new URL(item.url);
    } catch {
      continue;
    }
    const host = item.host.toLowerCase().replace(/^www\./, "");
    if (!host || isAggregatorHost(host)) continue;

    const category =
      item.category ?? classifyOfficialLinkCategory(item.label, item.url);
    const label = cleanOfficialLinkLabel(item.label, host, parsed.pathname);

    if (category === "PORTAL") {
      if (seenPortals.has(host)) continue;
      seenPortals.add(host);
    }

    const hostLabelKey = `${host}||${label.toLowerCase()}`;
    if (seenHostLabels.has(hostLabelKey)) continue;

    seenUrls.add(canonical);
    seenHostLabels.add(hostLabelKey);
    hostSet.add(host);
    deduped.push({ label, url: item.url.trim(), host, category });
  }

  return {
    officialLinks: deduped.slice(0, 10),
    detectedHosts: [...hostSet].slice(0, 10),
  };
}

export function extractOfficialLinks(
  rawLinks: Array<{ label: string; url: string }>,
): { officialLinks: DiscoveryOfficialLink[]; detectedHosts: string[] } {
  const candidates: DiscoveryOfficialLink[] = [];

  for (const item of rawLinks) {
    const rawUrl = item.url.trim();
    if (!rawUrl) continue;
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      continue;
    }
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") continue;
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    if (isAggregatorHost(host)) continue;

    if (
      isOfficialPortalHost(host) ||
      /answer\s*key|response\s*sheet|challenge|objection|login/i.test(
        item.label,
      )
    ) {
      const label = cleanOfficialLinkLabel(item.label, host, parsed.pathname);
      candidates.push({
        label,
        url: rawUrl,
        host,
        category: classifyOfficialLinkCategory(label, rawUrl),
      });
    }
  }

  return finalizeOfficialLinks(candidates);
}

export function mergeOfficialLinks(
  existing: DiscoveryOfficialLink[],
  incoming: DiscoveryOfficialLink[],
): { officialLinks: DiscoveryOfficialLink[]; detectedHosts: string[] } {
  return finalizeOfficialLinks([...existing, ...incoming]);
}

/** Strips SEO noise from Sarkari Result / Telegram titles into a clean cycle title. */
export function cleanExamTitle(raw: string): string {
  let title = raw.replace(/\s+/g, " ").trim();
  title = title
    .replace(/\b(?:provisional|final|tentative)\s+answer\s*key\b/gi, "")
    .replace(/\banswer\s*key\b/gi, "")
    .replace(/\bresponse\s*sheet\b/gi, "")
    .replace(/\bmarks\s+calculator\s+(?:and|&)\s+rank\s+predictor\b/gi, "")
    .replace(/\brank\s+(?:and|&)\s+marks\s+calculator\b/gi, "")
    .replace(/\bmarks\s+calculator\b/gi, "")
    .replace(/\brank\s+predictor\b/gi, "")
    .replace(
      /\b(?:download|released|declared|link\s+active|out\s+now|out)\b/gi,
      "",
    )
    .replace(/\b(?:updated|revised)\b/gi, "")
    .replace(/\s*[-–—|:]+\s*$/g, "")
    .replace(/^\s*[-–—|:]+\s*/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();

  // Normalize "Tier-I" / "Tier I" / "TIRE I" style variants neatly.
  title = title
    .replace(/\bTIRE\b/gi, "Tier")
    .replace(/\bTier[-\s]?I\b/gi, "Tier 1")
    .replace(/\bTier[-\s]?II\b/gi, "Tier 2");

  return title.slice(0, 160).trim() || raw.slice(0, 160).trim();
}

export function slugifyExamTitle(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 90);
  return base || "exam-cycle";
}

export function inferBoardAndRegion(
  title: string,
  hosts: string[],
): {
  examBody: string;
  regionType: RegionType;
  isSupportedBoard: boolean;
} {
  const text = `${title} ${hosts.join(" ")}`.toUpperCase();

  if (
    /\bRRB\b|\bRAILWAY\b|\bRRC\b|\bRPF\b/.test(text) ||
    hosts.some((h) => h.includes("rrb"))
  ) {
    return {
      examBody: "RRB",
      regionType: "RRB_ZONES_21",
      isSupportedBoard: true,
    };
  }
  if (
    /\bSSC\b|\bSTAFF SELECTION\b/.test(text) ||
    hosts.some(
      (h) =>
        h.includes("ssc.gov") || h.includes("ssc.nic") || h.includes("cbexams"),
    )
  ) {
    return { examBody: "SSC", regionType: "STATES_36", isSupportedBoard: true };
  }
  if (/\bIBPS\b/.test(text)) {
    return {
      examBody: "IBPS",
      regionType: "STATES_36",
      isSupportedBoard: true,
    };
  }
  if (/\bSBI\b/.test(text)) {
    return { examBody: "SBI", regionType: "STATES_36", isSupportedBoard: true };
  }
  if (/\bUPPRPB\b|\bUP\s+POLICE\b/.test(text)) {
    return {
      examBody: "UPPRPB",
      regionType: "STATES_36",
      isSupportedBoard: true,
    };
  }
  if (/\bUPSSSC\b/.test(text)) {
    return {
      examBody: "UPSSSC",
      regionType: "STATES_36",
      isSupportedBoard: true,
    };
  }
  if (
    /\bUPPSC\b|\bBPSC\b|\bRPSC\b|\bMPPSC\b|\bMPSC\b|\bWBPSC\b|\bKPSC\b|\bTNPSC\b|\bHSSC\b|\bDSSSB\b/.test(
      text,
    )
  ) {
    const match =
      /\b(UPPSC|BPSC|RPSC|MPPSC|MPSC|WBPSC|KPSC|TNPSC|HSSC|DSSSB)\b/.exec(text);
    return {
      examBody: match?.[1] ?? "STATE",
      regionType: "STATES_36",
      isSupportedBoard: true,
    };
  }
  if (/\bNTA\b|\bCUET\b|\bNEET\b|\bJEE\b|\bUGC\s*NET\b/.test(text)) {
    return {
      examBody: "NTA",
      regionType: "STATES_36",
      isSupportedBoard: false,
    };
  }
  return {
    examBody: "OTHER",
    regionType: "STATES_36",
    isSupportedBoard: false,
  };
}

export function inferMarkingScheme(
  title: string,
  examBody: string,
): {
  markingScheme: DiscoverySuggestedPayload["markingScheme"];
  challengeFeeInr: number | null;
  supportedLanguages: PaperLanguage[];
  verifyFlags: string[];
} {
  const upper = title.toUpperCase();
  const verifyFlags = ["MARKING_SCHEME"];

  if (examBody === "RRB") {
    return {
      markingScheme: {
        rightMarks: "1.00000",
        wrongMarks: "0.33333",
        maxMarks: "100.00000",
        bonusPolicy: "DROPPED_ALL",
      },
      challengeFeeInr: 50,
      supportedLanguages: [
        "EN",
        "HI",
        "AS",
        "BN",
        "GU",
        "KN",
        "KOK",
        "ML",
        "MNI",
        "MR",
        "OR",
        "PA",
        "TA",
        "TE",
        "UR",
      ],
      verifyFlags,
    };
  }

  if (examBody === "SSC") {
    if (/\bCPO\b/.test(upper)) {
      return {
        markingScheme: {
          rightMarks: "1.00000",
          wrongMarks: "0.25000",
          maxMarks: "200.00000",
          bonusPolicy: "INCLUDE_IN_TOTAL",
        },
        challengeFeeInr: 100,
        supportedLanguages: ["EN", "HI"],
        verifyFlags,
      };
    }
    if (/\bGD\b/.test(upper)) {
      return {
        markingScheme: {
          rightMarks: "2.00000",
          wrongMarks: "0.25000",
          maxMarks: "160.00000",
          bonusPolicy: "INCLUDE_IN_TOTAL",
        },
        challengeFeeInr: 100,
        supportedLanguages: [
          "EN",
          "HI",
          "BN",
          "GU",
          "KN",
          "ML",
          "MR",
          "OR",
          "PA",
          "TA",
          "TE",
          "UR",
        ],
        verifyFlags,
      };
    }
    if (/\bCGL\b|\bCHSL\b|\bSELECTION\s+POST\b/.test(upper)) {
      return {
        markingScheme: {
          rightMarks: "2.00000",
          wrongMarks: "0.50000",
          maxMarks: "200.00000",
          bonusPolicy: "INCLUDE_IN_TOTAL",
        },
        challengeFeeInr: 100,
        supportedLanguages: ["EN", "HI"],
        verifyFlags,
      };
    }
    return {
      markingScheme: {
        rightMarks: "1.00000",
        wrongMarks: "0.25000",
        maxMarks: "100.00000",
        bonusPolicy: "INCLUDE_IN_TOTAL",
      },
      challengeFeeInr: 100,
      supportedLanguages: ["EN", "HI"],
      verifyFlags,
    };
  }

  return {
    markingScheme: {
      rightMarks: "1.00000",
      wrongMarks: "0.25000",
      maxMarks: "100.00000",
      bonusPolicy: "INCLUDE_IN_TOTAL",
    },
    challengeFeeInr: null,
    supportedLanguages: ["EN", "HI"],
    verifyFlags: [...verifyFlags, "PARSER_TEMPLATE"],
  };
}

export function inferParserTemplateKey(
  hosts: string[],
  examBody: string,
): string | null {
  const hostJoined = hosts.join(" ").toLowerCase();
  if (hostJoined.includes("cbexams.com")) return "ssc-eduquity";
  if (hostJoined.includes("rrb.digialm.com") || examBody === "RRB") {
    return "tcs-ion-rrb";
  }
  if (hostJoined.includes("digialm.com") || examBody === "SSC") {
    return "tcs-ion-ssc";
  }
  return null;
}

function tokenizeForDedupe(text: string): Set<string> {
  const stop = new Set([
    "tier",
    "exam",
    "answer",
    "key",
    "response",
    "sheet",
    "marks",
    "rank",
    "calculator",
    "predictor",
    "out",
    "live",
    "download",
    "the",
    "and",
    "for",
    "in",
    "of",
  ]);
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((t) => t.length >= 2 && !stop.has(t)),
  );
}

export function detectDuplicateCycle(
  candidateName: string,
  candidateSlug: string,
  existingCycles: Array<{ id: string; slug: string; name: string }>,
): string | null {
  const exactSlug = existingCycles.find((c) => c.slug === candidateSlug);
  if (exactSlug) return exactSlug.id;

  const a = tokenizeForDedupe(candidateName);
  if (a.size === 0) return null;

  for (const cycle of existingCycles) {
    const b = tokenizeForDedupe(cycle.name);
    if (b.size === 0) continue;
    let inter = 0;
    for (const token of a) {
      if (b.has(token)) inter++;
    }
    const union = a.size + b.size - inter;
    if (union > 0 && inter / union >= 0.72) {
      return cycle.id;
    }
  }
  return null;
}

/**
 * Builds a deterministic cross-source exam key so Sarkari Web, RSS, and Telegram
 * announcements for the same exam merge into one inbox card.
 */
export function buildCanonicalExamKey(rawTitle: string): string {
  const normalized = rawTitle
    .toLowerCase()
    .replace(/\bfor\s+\d+\s+posts?\b/g, " ")
    .replace(/\bkaise\s+check\s+kare\b/g, " ")
    .replace(/\btire[-\s]*i\b|\btier[-\s]*i\b|\btier[-\s]*1\b/g, " tier1 ")
    .replace(/\btier[-\s]*ii\b|\btier[-\s]*2\b/g, " tier2 ")
    .replace(/\bcbt[-\s]*i\b|\bcbt[-\s]*1\b/g, " cbt1 ")
    .replace(/\bcbt[-\s]*ii\b|\bcbt[-\s]*2\b/g, " cbt2 ")
    .replace(/\bpaper[-\s]*i\b|\bpaper[-\s]*1\b/g, " ")
    .replace(/\bpaper[-\s]*ii\b|\bpaper[-\s]*2\b/g, " ")
    .replace(/[^a-z0-9\s]/g, " ");

  const noise = new Set([
    "answer",
    "key",
    "keys",
    "response",
    "sheet",
    "question",
    "paper",
    "provisional",
    "final",
    "tentative",
    "revised",
    "updated",
    "official",
    "download",
    "released",
    "declared",
    "out",
    "now",
    "link",
    "active",
    "marks",
    "mark",
    "rank",
    "calculator",
    "predictor",
    "pdf",
    "check",
    "and",
    "the",
    "for",
    "with",
    "from",
    "new",
  ]);

  const tokens = [
    ...new Set(
      normalized.split(/\s+/).filter((t) => t.length >= 2 && !noise.has(t)),
    ),
  ];
  const years = tokens.filter((t) => /^20\d{2}$/.test(t)).sort();
  const rest = tokens.filter((t) => !/^20\d{2}$/.test(t)).sort();
  return [...rest, ...years].join("-").slice(0, 120) || "unknown-exam";
}

export function classifyDiscoveredExam(params: {
  rawTitle: string;
  links: Array<{ label: string; url: string }>;
  existingCycles: Array<{ id: string; slug: string; name: string }>;
}): {
  canonicalExamKey: string;
  suggestedPayload: DiscoverySuggestedPayload;
  officialLinks: DiscoveryOfficialLink[];
  detectedHosts: string[];
  duplicateCycleId: string | null;
} {
  const cleanedName = cleanExamTitle(params.rawTitle);
  const canonicalExamKey = buildCanonicalExamKey(params.rawTitle);
  const { officialLinks, detectedHosts } = extractOfficialLinks(params.links);
  const { examBody, regionType, isSupportedBoard } = inferBoardAndRegion(
    cleanedName,
    detectedHosts,
  );
  const { markingScheme, challengeFeeInr, supportedLanguages, verifyFlags } =
    inferMarkingScheme(cleanedName, examBody);
  const suggestedParserKey = inferParserTemplateKey(detectedHosts, examBody);
  const slug = slugifyExamTitle(cleanedName);
  const duplicateCycleId = detectDuplicateCycle(
    cleanedName,
    slug,
    params.existingCycles,
  );

  const finalVerifyFlags = [...verifyFlags];
  if (!suggestedParserKey && !finalVerifyFlags.includes("PARSER_TEMPLATE")) {
    finalVerifyFlags.push("PARSER_TEMPLATE");
  }
  if (detectedHosts.length === 0) {
    finalVerifyFlags.push("ALLOWED_HOSTS");
  }
  if (duplicateCycleId) {
    finalVerifyFlags.push("POSSIBLE_DUPLICATE");
  }

  const confidence: DiscoverySuggestedPayload["confidence"] =
    isSupportedBoard && suggestedParserKey && detectedHosts.length > 0
      ? "HIGH"
      : isSupportedBoard
        ? "MEDIUM"
        : "LOW";

  return {
    canonicalExamKey,
    suggestedPayload: {
      name: cleanedName,
      slug,
      examBody,
      regionType,
      supportedLanguages,
      markingScheme,
      challengeFeeInr,
      suggestedParserKey,
      allowedHosts: detectedHosts,
      confidence,
      verifyFlags: finalVerifyFlags,
      isSupportedBoard,
    },
    officialLinks,
    detectedHosts,
    duplicateCycleId,
  };
}
