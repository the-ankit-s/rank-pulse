import { describe, expect, it } from "bun:test";
import { canonicalizeSheetUrl } from "../fetch/url-canonical";

describe("canonicalizeSheetUrl", () => {
  it("normalizes scheme, host, default port, fragment, and query order while preserving enckey case", () => {
    const a = canonicalizeSheetUrl(
      "HTTPS://SSCExams.CBExams.com:443/SicpoT12026/ViewCandResponse.aspx?b=2&enckey=AbCdEf#top",
    );
    const b = canonicalizeSheetUrl(
      "https://sscexams.cbexams.com/SicpoT12026/ViewCandResponse.aspx?enckey=AbCdEf&b=2",
    );
    expect(a.canonicalUrlHash).toBe(b.canonicalUrlHash);
    expect(a.targetHost).toBe("sscexams.cbexams.com");

    const c = canonicalizeSheetUrl(
      "https://sscexams.cbexams.com/SicpoT12026/ViewCandResponse.aspx?enckey=abcdef&b=2",
    );
    expect(c.canonicalUrlHash).not.toBe(a.canonicalUrlHash);
  });

  it("collapses Eduquity sibling parts (ViewCandResponse2..4.aspx) onto the same sheet key", () => {
    const partA = canonicalizeSheetUrl(
      "https://sscexams.cbexams.com/SicpoT12026/ViewCandResponse.aspx?enckey=1NkhnqSVJ4Pzudrwqas",
    );
    const partD = canonicalizeSheetUrl(
      "https://sscexams.cbexams.com/SicpoT12026/ViewCandResponse4.aspx?enckey=1NkhnqSVJ4Pzudrwqas",
    );
    expect(partA.canonicalUrlHash).toBe(partD.canonicalUrlHash);
  });
});
