import { describe, expect, it } from "bun:test";
import { createHash } from "node:crypto";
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
});
