import { describe, expect, it } from "bun:test";
import {
  buildInspectorSrcDoc,
  parsePickedElementEvent,
  stripUntrustedHtmlForInspector,
} from "../../../../web/src/lib/dom-inspector-sanitize";

describe("DOM Inspector sanitizer & postMessage validator", () => {
  it("strips scripts, iframes, objects, embeds, inline on* handlers, and javascript: URIs", () => {
    const dirty = `
      <html><head>
        <meta http-equiv="refresh" content="0;url=https://evil.com" />
        <script src="evil.js"></script>
        <script>alert("xss")</script>
      </head>
      <body onload="steal()">
        <a href="javascript:alert(1)" onclick="bad()">Click</a>
        <img src="q1.jpg" onerror="bad2()" />
        <iframe src="https://evil.com"></iframe>
        <object data="x"></object>
        <embed src="y" />
        <div class="keep">Visible Content</div>
      </body></html>
    `;

    const clean = stripUntrustedHtmlForInspector(dirty);
    expect(clean).not.toMatch(/<script/i);
    expect(clean).not.toMatch(/<iframe/i);
    expect(clean).not.toMatch(/<object/i);
    expect(clean).not.toMatch(/<embed/i);
    expect(clean).not.toMatch(/onload=/i);
    expect(clean).not.toMatch(/onclick=/i);
    expect(clean).not.toMatch(/onerror=/i);
    expect(clean).not.toMatch(/javascript:/i);
    expect(clean).not.toMatch(/http-equiv="refresh"/i);
    expect(clean).toContain("Visible Content");

    const srcDoc = buildInspectorSrcDoc(dirty);
    expect(srcDoc).toContain("RANKMITRA_ELEMENT_PICKED");
  });

  it("validates postMessage source window and Zod schema strictly", () => {
    const fakeWin = { id: "iframe" };
    const otherWin = { id: "other" };
    const validPayload = {
      type: "RANKMITRA_ELEMENT_PICKED",
      tag: "td",
      textPreview: "2201099887",
      cssCandidates: ["td.roll"],
      xpathCandidates: ["//tr[contains(.,'Roll')]/td[2]"],
    };

    expect(
      parsePickedElementEvent(
        { source: otherWin, data: validPayload },
        fakeWin,
      ),
    ).toBeNull();

    expect(
      parsePickedElementEvent(
        { source: fakeWin, data: { type: "WRONG", tag: "td" } },
        fakeWin,
      ),
    ).toBeNull();

    const parsed = parsePickedElementEvent(
      { source: fakeWin, data: validPayload },
      fakeWin,
    );
    expect(parsed?.tag).toBe("td");
    expect(parsed?.cssCandidates).toEqual(["td.roll"]);
  });
});
