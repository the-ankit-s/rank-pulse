import { describe, expect, it } from "bun:test";
import { createHash } from "node:crypto";
import {
  CPO_2025_PROFILE,
  formatExactCpo2025Score,
  generateCpo2025CalibratedCohort,
  WRONG_QUESTION_SEED_ID,
  WRONG_QUESTION_SEED_SHIFT,
} from "./cpo-2025-profile";
import {
  generateCpo2026RankMitraCohort,
  RANKMITRA_CPO_2026_REAL,
} from "./cpo-2026-real-profile";
import { generateSheetPayload, SSC_PARTS } from "./generator";
import { createMockSscHandler } from "./server";
import { OFFICIAL_BASE_PATH } from "./template-patcher";

const sha256 = (text: string) =>
  createHash("sha256").update(text, "utf8").digest("hex");

describe("mock SSC CPO answer-key server", () => {
  const handler = createMockSscHandler({ port: 4010 });

  it("returns byte-for-byte identical HTML and JSON for the same enckey", async () => {
    const url = `http://localhost:4010${OFFICIAL_BASE_PATH}/ViewCandResponse.aspx?enckey=TestSeedABC123`;
    const r1 = await handler(new Request(url));
    const r2 = await handler(new Request(url));
    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    const h1 = await r1.text();
    const h2 = await r2.text();
    expect(sha256(h1)).toBe(sha256(h2));

    const j1 = await handler(new Request(`${url}&format=json`));
    const j2 = await handler(new Request(`${url}&format=json`));
    expect(await j1.json()).toEqual(await j2.json());
  });

  it("produces different student details and answers for different enckey values", () => {
    const a = generateSheetPayload("SeedAlpha111", 1);
    const b = generateSheetPayload("SeedBeta222", 1);
    expect(a.profile.rollNumber).not.toBe(b.profile.rollNumber);
    expect(
      JSON.stringify(a.part.questions) !== JSON.stringify(b.part.questions),
    ).toBe(true);
  });

  it("keeps student metadata identical across all 4 separate part links", async () => {
    const enckey = "ConsistentStudent99";
    const rolls = new Set<string>();
    const names = new Set<string>();

    for (const part of SSC_PARTS) {
      const file =
        part === 1 ? "ViewCandResponse.aspx" : `ViewCandResponse${part}.aspx`;
      const res = await handler(
        new Request(
          `http://localhost:4010${OFFICIAL_BASE_PATH}/${file}?enckey=${enckey}&format=json`,
        ),
      );
      expect(res.status).toBe(200);
      const data = (await res.json()) as ReturnType<
        typeof generateSheetPayload
      >;
      rolls.add(data.profile.rollNumber);
      names.add(data.profile.candidateName);
      expect(data.part.questions.length).toBe(25);
    }

    expect(rolls.size).toBe(1);
    expect(names.size).toBe(1);
  });

  it("strips original saved comment, __VIEWSTATE, and matches Eduquity status cell counts", async () => {
    const enckey = "VerifyColors777";
    const url = `http://localhost:4010${OFFICIAL_BASE_PATH}/ViewCandResponse2.aspx?enckey=${enckey}`;
    const html = await (await handler(new Request(url))).text();
    const json = (await (
      await handler(new Request(`${url}&format=json`))
    ).json()) as ReturnType<typeof generateSheetPayload>;

    expect(html).not.toContain("saved from url=");
    expect(html).toContain('id="__VIEWSTATE" value=""');
    expect(html).toContain(json.profile.rollNumber);
    expect(html).toContain(json.profile.candidateName);
    expect(html).toContain(`ViewCandResponse.aspx?enckey=${enckey}`);
    expect(html).toContain(`ViewCandResponse3.aspx?enckey=${enckey}`);
    expect(html).toContain(`ViewCandResponse4.aspx?enckey=${enckey}`);

    const greens = (html.match(/bgcolor="green"/g) ?? []).length;
    const reds = (html.match(/bgcolor="red"/g) ?? []).length;
    const yellows = (html.match(/bgcolor="yellow"/g) ?? []).length;
    const grays = (html.match(/bgcolor="gray"/g) ?? []).length;

    expect(greens).toBe(json.part.right);
    expect(reds).toBe(json.part.wrong);
    expect(yellows).toBe(json.part.wrong + json.part.unattempted);
    expect(grays).toBe(json.part.unattempted);
  });

  it("blocks path traversal on /assets/ and redirects /random cleanly", async () => {
    const trav = await handler(
      new Request("http://localhost:4010/assets/1/..%2F..%2Fsecret.txt"),
    );
    expect([403, 404]).toContain(trav.status);

    const rand = await handler(new Request("http://localhost:4010/random"));
    expect(rand.status).toBe(302);
    expect(rand.headers.get("location")).toContain(
      `${OFFICIAL_BASE_PATH}/ViewCandResponse.aspx?enckey=`,
    );
  });

  it("supports FINAL_CLEAN, CONFLICT, MASS_FLIP, TAMPER_CHOSEN, and CUSTOM overrides", async () => {
    const h = createMockSscHandler({ port: 4010 });
    const baseUrl = `http://localhost:4010${OFFICIAL_BASE_PATH}/ViewCandResponse.aspx`;

    // Dashboard HTML loads cleanly
    const dash = await h(new Request("http://localhost:4010/"));
    expect(dash.status).toBe(200);
    const dashHtml = await dash.text();
    expect(dashHtml).toContain("Mock SSC CPO 2026 — Test Bench");
    expect(dashHtml).toContain("Key &amp; Quorum Lab");
    expect(dashHtml).toContain("Candidate Inspector");

    // Get paired same-shift enckeys with opposite CONFLICT parity
    const pairRes = await h(
      new Request("http://localhost:4010/__sample-pair?seed=test-pair"),
    );
    const { pair } = (await pairRes.json()) as {
      pair: [
        { enckey: string; testDate: string; testTimeAndShift: string },
        { enckey: string; testDate: string; testTimeAndShift: string },
      ];
    };
    expect(pair[0].testDate).toBe(pair[1].testDate);
    expect(pair[0].testTimeAndShift).toBe(pair[1].testTimeAndShift);

    // Baseline tentative
    const baseJson = (await (
      await h(new Request(`${baseUrl}?enckey=${pair[0].enckey}&format=json`))
    ).json()) as ReturnType<typeof generateSheetPayload>;

    // FINAL_CLEAN keeps chosenOption identical while mutating Q3, Q28, Q55
    await h(
      new Request("http://localhost:4010/__control", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ preset: "final_clean" }),
      }),
    );
    const cleanJson = (await (
      await h(new Request(`${baseUrl}?enckey=${pair[0].enckey}&format=json`))
    ).json()) as ReturnType<typeof generateSheetPayload>;
    expect(cleanJson.changedQuestions).toContain(28);
    expect(cleanJson.changedQuestions).toContain(55);
    expect(
      baseJson.part.questions.every(
        (q, i) => q.chosenOption === cleanJson.part.questions[i]?.chosenOption,
      ),
    ).toBe(true);

    // CONFLICT splits Q4 between paired students
    await h(
      new Request("http://localhost:4010/__control", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ preset: "conflict" }),
      }),
    );
    const c1 = (await (
      await h(new Request(`${baseUrl}?enckey=${pair[0].enckey}&format=json`))
    ).json()) as ReturnType<typeof generateSheetPayload>;
    const c2 = (await (
      await h(new Request(`${baseUrl}?enckey=${pair[1].enckey}&format=json`))
    ).json()) as ReturnType<typeof generateSheetPayload>;
    expect(
      c1.part.questions.find((q) => q.questionNo === 4)?.officialOption,
    ).not.toBe(
      c2.part.questions.find((q) => q.questionNo === 4)?.officialOption,
    );

    // MASS_FLIP flips 25 questions (25%)
    await h(
      new Request("http://localhost:4010/__control", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ preset: "mass_flip" }),
      }),
    );
    const massJson = (await (
      await h(new Request(`${baseUrl}?enckey=${pair[0].enckey}&format=json`))
    ).json()) as ReturnType<typeof generateSheetPayload>;
    expect(massJson.changedQuestions.length).toBe(25);

    // TAMPER_CHOSEN flips Q1 chosenOption
    await h(
      new Request("http://localhost:4010/__control", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ preset: "tamper" }),
      }),
    );
    const tampJson = (await (
      await h(new Request(`${baseUrl}?enckey=${pair[0].enckey}&format=json`))
    ).json()) as ReturnType<typeof generateSheetPayload>;
    expect(tampJson.part.questions[0]?.chosenOption).not.toBe(
      baseJson.part.questions[0]?.chosenOption,
    );

    // Security trap endpoints
    const ssrf = await h(new Request("http://localhost:4010/__redirect-ssrf"));
    expect(ssrf.status).toBe(302);
    expect(ssrf.headers.get("location")).toContain("169.254.169.254");

    const oversize = await h(new Request("http://localhost:4010/__oversize"));
    expect((await oversize.text()).length).toBeGreaterThan(2 * 1024 * 1024);

    // Built-in self-test passes every assertion
    const selfTest = (await (
      await h(new Request("http://localhost:4010/__self-test"))
    ).json()) as { checks: Array<{ name: string; pass: boolean }> };
    expect(selfTest.checks.every((c) => c.pass)).toBe(true);

    // Request log captured hits
    const logs = (await (
      await h(new Request("http://localhost:4010/__logs"))
    ).json()) as { logs: unknown[] };
    expect(logs.logs.length).toBeGreaterThan(0);
  });

  it("supports v2 key-diff, loopback-only Rank Mitra proxy guards, download header, and outcomeCounts", async () => {
    const h = createMockSscHandler({ port: 4010 });
    const enckey = "DiffCheckKey123";
    const baseUrl = `http://localhost:4010${OFFICIAL_BASE_PATH}/ViewCandResponse.aspx?enckey=${enckey}`;

    // Tentative key-diff has 4 parts × 25 Qs, overall accuracy, and 0 diffs
    const baseDiff = (await (
      await h(new Request(`http://localhost:4010/__key-diff?enckey=${enckey}`))
    ).json()) as {
      diffs: unknown[];
      scoreDelta: string;
      overall: { totalQuestions: number; accuracyPct: number };
      partSummaries: Array<{
        questions: Array<{
          tentativeOfficialOption: number;
          transition: string;
        }>;
      }>;
    };
    expect(baseDiff.diffs.length).toBe(0);
    expect(Number(baseDiff.scoreDelta)).toBe(0);
    expect(baseDiff.overall.totalQuestions).toBe(100);
    expect(baseDiff.overall.accuracyPct).toBeGreaterThanOrEqual(0);
    expect(baseDiff.overall.accuracyPct).toBeLessThanOrEqual(100);
    expect(baseDiff.partSummaries.length).toBe(4);
    expect(baseDiff.partSummaries.every((p) => p.questions.length === 25)).toBe(
      true,
    );
    expect(
      baseDiff.partSummaries[0]?.questions[0]?.tentativeOfficialOption,
    ).toBeGreaterThanOrEqual(1);
    expect(baseDiff.partSummaries[0]?.questions[0]?.transition).toBeDefined();

    // Switching to FINAL_CLEAN reports diffs across parts
    await h(
      new Request("http://localhost:4010/__control", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ preset: "final_clean" }),
      }),
    );
    const finalDiff = (await (
      await h(new Request(`http://localhost:4010/__key-diff?enckey=${enckey}`))
    ).json()) as { diffs: Array<{ questionNo: number }> };
    expect(finalDiff.diffs.length).toBeGreaterThanOrEqual(3);

    // Loopback-only SSRF guards block external hosts
    const badCycles = await h(
      new Request("http://localhost:4010/__rm-cycles?apiBase=http://evil.com"),
    );
    expect(badCycles.status).toBe(400);

    const badSend = await h(
      new Request("http://localhost:4010/__send-to-rankmitra", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          apiBase: "http://169.254.169.254",
          examCycleId: "00000000-0000-4000-8000-000000000001",
          enckey,
        }),
      }),
    );
    expect(badSend.status).toBe(400);

    const missingSend = await h(
      new Request("http://localhost:4010/__send-to-rankmitra", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ apiBase: "http://localhost:3001" }),
      }),
    );
    expect(missingSend.status).toBe(400);

    // ?download=1 adds Content-Disposition attachment header
    const dlRes = await h(new Request(`${baseUrl}&download=1`));
    expect(dlRes.status).toBe(200);
    expect(dlRes.headers.get("content-disposition")).toContain(
      `attachment; filename="mock-ssc-${enckey}-part1.html"`,
    );

    // /__logs returns outcomeCounts and full URL per entry
    const logsData = (await (
      await h(new Request("http://localhost:4010/__logs"))
    ).json()) as {
      logs: Array<{ url: string; outcome: string }>;
      outcomeCounts: Record<string, number>;
    };
    expect(logsData.logs[0]?.url).toContain("download=1");
    expect(logsData.outcomeCounts.OK).toBe(1);
  });

  it("renders valid v3 dashboard JS with slider dirty-state protection and forwards validated Rank Mitra tags", async () => {
    const h = createMockSscHandler({ port: 4010 });
    const dashHtml = await (
      await h(new Request("http://localhost:4010/"))
    ).text();
    const match = dashHtml.match(/<script>([\s\S]*?)<\/script>/);
    expect(match).not.toBeNull();
    // Must parse as valid JS without executing DOM code
    expect(() => new Function(match?.[1] ?? "")).not.toThrow();

    expect(dashHtml).toContain("Key Revisions &amp; Quorum");
    expect(dashHtml).toContain("Latency, Outages &amp; Faults");
    expect(dashHtml).toContain("Security &amp; Anti-Spoofing");
    expect(dashHtml).toContain("Auto-Apply");
    expect(dashHtml).toContain("Export CSV");
    expect(dashHtml).toContain("qDetailPanel");
    expect(dashHtml).toContain("(!chaosDirty && activeDragCount === 0)");

    // Loopback mock target to verify optional tag forwarding & fallback sanitization
    let capturedBody: Record<string, unknown> | null = null;
    const stubApi = Bun.serve({
      port: 0,
      async fetch(req) {
        capturedBody = (await req.json()) as Record<string, unknown>;
        return Response.json({ jobId: "stub-job-123" });
      },
    });
    try {
      const okRes = await h(
        new Request("http://localhost:4010/__send-to-rankmitra", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            apiBase: `http://127.0.0.1:${stubApi.port}`,
            examCycleId: "00000000-0000-4000-8000-000000000001",
            enckey: "TagTest1",
            verticalCategory: "OBC",
            gender: "FEMALE",
            regionCode: "UP",
          }),
        }),
      );
      expect(okRes.status).toBe(200);
      expect(capturedBody?.verticalCategory).toBe("OBC");
      expect(capturedBody?.gender).toBe("FEMALE");
      expect(capturedBody?.regionCode).toBe("UP");

      const fallbackRes = await h(
        new Request("http://localhost:4010/__send-to-rankmitra", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            apiBase: `http://127.0.0.1:${stubApi.port}`,
            examCycleId: "00000000-0000-4000-8000-000000000001",
            enckey: "TagTest2",
            verticalCategory: "INVALID",
            gender: "BOGUS",
            regionCode: "bad/code",
          }),
        }),
      );
      expect(fallbackRes.status).toBe(200);
      expect(capturedBody?.verticalCategory).toBe("UR");
      expect(capturedBody?.gender).toBe("MALE");
      expect(capturedBody?.regionCode).toBe("DL");
    } finally {
      stubApi.stop(true);
    }
  });

  it("supports HTTP 429, wrong-board login page, XSS inject, and dropPartLinks faults", async () => {
    const h = createMockSscHandler({ port: 4010 });
    const baseUrl = `http://localhost:4010${OFFICIAL_BASE_PATH}/ViewCandResponse.aspx?enckey=FaultTest1`;

    await h(
      new Request("http://localhost:4010/__control", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          preset: "rate_limit",
          chaos: { error429Rate: 1 },
        }),
      }),
    );
    expect((await h(new Request(baseUrl))).status).toBe(429);

    await h(
      new Request("http://localhost:4010/__control", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ preset: "wrong_board" }),
      }),
    );
    const loginHtml = await (await h(new Request(baseUrl))).text();
    expect(loginHtml).toContain("Session Expired");

    await h(
      new Request("http://localhost:4010/__control", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          preset: "xss",
          scenario: { xssInject: true, dropPartLinks: true },
        }),
      }),
    );
    const xssHtml = await (await h(new Request(baseUrl))).text();
    expect(xssHtml).toContain("<script>window.__xss=1</script>");
    expect(xssHtml).not.toContain('id="P2"');

    // failParts returns 503 only for the requested parts
    await h(
      new Request("http://localhost:4010/__control", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          preset: "healthy",
          scenario: { failParts: [3, 4] },
        }),
      }),
    );
    expect(
      (
        await h(
          new Request(
            `http://localhost:4010${OFFICIAL_BASE_PATH}/ViewCandResponse.aspx?enckey=PartFail1`,
          ),
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await h(
          new Request(
            `http://localhost:4010${OFFICIAL_BASE_PATH}/ViewCandResponse2.aspx?enckey=PartFail1`,
          ),
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await h(
          new Request(
            `http://localhost:4010${OFFICIAL_BASE_PATH}/ViewCandResponse3.aspx?enckey=PartFail1`,
          ),
        )
      ).status,
    ).toBe(503);
    expect(
      (
        await h(
          new Request(
            `http://localhost:4010${OFFICIAL_BASE_PATH}/ViewCandResponse4.aspx?enckey=PartFail1`,
          ),
        )
      ).status,
    ).toBe(503);
  });

  it("serves Discovery Lab dashboard tab and passes all 3 discovery suites", async () => {
    const h = createMockSscHandler({ port: 0 });
    const dashHtml = await (
      await h(new Request("http://localhost:4010/"))
    ).text();
    expect(dashHtml).toContain('data-tab="discovery"');
    expect(dashHtml).toContain("Discovery Sources Test Lab");

    const srv = Bun.serve({ port: 0, fetch: h });
    try {
      const origin = `http://127.0.0.1:${srv.port}`;

      // All 3 suites in normal mode (includes ~4.8s real 1.2s delay across 5 detail fetches).
      const normalRes = await fetch(`${origin}/__discovery/run-tests`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ target: "all", mode: "normal" }),
      });
      expect(normalRes.status).toBe(200);
      const normal = (await normalRes.json()) as {
        allPass: boolean;
        suites: Array<{
          key: string;
          status: string;
          checks: Array<{ name: string; pass: boolean; detail: string }>;
        }>;
      };
      expect(normal.suites).toHaveLength(3);
      expect(normal.allPass).toBe(true);

      // Blocked & CAPTCHA modes stop politely without bypassing.
      for (const mode of ["blocked", "captcha"] as const) {
        const res = await fetch(`${origin}/__discovery/run-tests`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ target: "sarkari_web", mode }),
        });
        const data = (await res.json()) as { allPass: boolean };
        expect(data.allPass).toBe(true);

        const tgRes = await fetch(`${origin}/__discovery/run-tests`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ target: "telegram_web", mode }),
        });
        const tgData = (await tgRes.json()) as { allPass: boolean };
        expect(tgData.allPass).toBe(true);
      }

      // Loopback SSRF guard rejects non-local manual URLs.
      const ssrfRes = await fetch(`${origin}/__discovery/run-tests`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          target: "manual_import",
          manualUrl: "https://example.com/blocked",
        }),
      });
      expect(ssrfRes.status).toBe(400);
    } finally {
      srv.stop(true);
    }
  }, 20_000);

  it("generates deterministic SSC CPO 2025 calibrated cohorts with exact scoring, ties, wrong-Q, and quarantine", () => {
    const a = generateCpo2025CalibratedCohort(480);
    const b = generateCpo2025CalibratedCohort(480);
    expect(a.candidates.length).toBe(481); // 480 verified + 1 quarantined
    expect(a.quarantinedCount).toBe(1);
    expect(a.tiedPairRawScore).toBe(b.tiedPairRawScore);
    expect(a.candidates[0]?.rawScore).toBe(b.candidates[0]?.rawScore);

    // Every candidate matches exact BigInt quarter-mark math & 50 Qs/subject.
    for (const c of a.candidates) {
      const bonusInt = Math.round(Number(c.bonusMarks));
      expect(
        formatExactCpo2025Score(c.rightCount, c.wrongCount, bonusInt),
      ).toBe(c.rawScore);
      expect(c.subjectBreakdown.length).toBe(4);
      for (const s of c.subjectBreakdown) {
        expect(s.right + s.wrong + s.unattempted + s.bonus + s.dropped).toBe(
          50,
        );
      }
    }

    // Wrong question consensus seeded on hardest shift (40 attempts).
    const wrongQAttempts = a.candidates.filter(
      (c) =>
        !c.isQuarantined &&
        c.shiftKey === WRONG_QUESTION_SEED_SHIFT &&
        c.responses.some((r) => r.questionId === WRONG_QUESTION_SEED_ID),
    );
    expect(wrongQAttempts.length).toBe(40);
    expect(CPO_2025_PROFILE.shifts.length).toBe(12);
    expect(CPO_2025_PROFILE.totalVacancies).toBe(3073);
  });

  it("guards /__testing/* endpoints in production mode", async () => {
    const prevEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    try {
      const mockHandler = createMockSscHandler({ port: 4019 });
      const res = await mockHandler(
        new Request("http://localhost:4019/__testing/status"),
      );
      expect(res.status).toBe(403);
      const rm26Res = await mockHandler(
        new Request("http://localhost:4019/__testing/cpo-2026/status"),
      );
      expect(rm26Res.status).toBe(403);
    } finally {
      process.env.NODE_ENV = prevEnv;
    }
  });

  it("generates deterministic SSC CPO 2026 RankMitra benchmark cohorts with exact real totals and anchor candidate", () => {
    const shiftSum = RANKMITRA_CPO_2026_REAL.shifts.reduce(
      (sum, s) => sum + s.realCount,
      0,
    );
    const catSum = RANKMITRA_CPO_2026_REAL.categories.reduce(
      (sum, c) => sum + c.realCount,
      0,
    );
    const genderSum = RANKMITRA_CPO_2026_REAL.genders.reduce(
      (sum, g) => sum + g.realCount,
      0,
    );
    expect(shiftSum).toBe(49_733);
    expect(catSum).toBe(49_733);
    expect(genderSum).toBe(49_733);

    const a = generateCpo2026RankMitraCohort(1200);
    const b = generateCpo2026RankMitraCohort(1200);
    expect(a.length).toBe(1200);
    expect(a.map((r) => `${r.id}:${r.rawScore}`)).toEqual(
      b.map((r) => `${r.id}:${r.rawScore}`),
    );

    const byShift = new Map<string, number>();
    for (const r of a) {
      byShift.set(r.shiftKey, (byShift.get(r.shiftKey) ?? 0) + 1);
    }
    expect(byShift.size).toBe(12);
    for (const cnt of byShift.values()) {
      expect(cnt).toBeGreaterThanOrEqual(35);
    }

    const anchor = a.find((r) => r.rollNumber === "226130049110");
    expect(anchor).toBeDefined();
    expect(anchor?.isAnchor).toBe(true);
    expect(anchor?.rawScore).toBe("60.25000");
    expect(anchor?.subjectBreakdown.map((s) => s.marks)).toEqual([
      "19.00000",
      "5.75000",
      "19.50000",
      "16.00000",
    ]);
    const subjSum =
      anchor?.subjectBreakdown.reduce((sum, s) => sum + Number(s.marks), 0) ??
      0;
    expect(subjSum).toBe(60.25);
  });
});
