import { describe, expect, it } from "bun:test";
import { app } from "../../app";

describe("Phase 2B HTTP routes", () => {
  it("GET /api/analytics/presets returns all 5 normalization presets", async () => {
    const res = await app.request("/api/analytics/presets");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { presets: Record<string, unknown> };
    expect(Object.keys(body.presets).sort()).toEqual([
      "Formula-2",
      "New",
      "Old",
      "equipercentile",
      "z-score",
    ]);
  });

  it("POST /api/analytics/:examCycleId/tie-breaker-preview computes deterministic preview", async () => {
    const res = await app.request(
      "/api/analytics/00000000-0000-4000-8000-000000000001/tie-breaker-preview",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          candidates: [
            {
              rollNumber: "R1",
              candidateName: "Zoya",
              dob: "2001-04-10",
              score: "150.00000",
            },
            {
              rollNumber: "R2",
              candidateName: "Ananya",
              dob: "1999-02-01",
              score: "150.00000",
            },
          ],
          sequence: [{ order: 1, rule: "DOB_OLDER_FIRST" }],
        }),
      },
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      rows: { rollNumber: string; decidingRule: string }[];
    };
    expect(body.rows.map((r) => r.rollNumber)).toEqual(["R2", "R1"]);
    expect(body.rows[0]?.decidingRule).toBe("DOB_OLDER_FIRST");
  });

  it("GET /api/analytics/:examCycleId/objections requires shiftKey", async () => {
    const res = await app.request(
      "/api/analytics/00000000-0000-4000-8000-000000000001/objections",
    );
    expect(res.status).toBe(400);
  });

  it("guards admin normalization and objection routes with RBAC", async () => {
    const normRes = await app.request("/api/admin/normalization/publish", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    expect([401, 503]).toContain(normRes.status);

    const objRes = await app.request(
      "/api/admin/objections/00000000-0000-4000-8000-000000000001",
    );
    expect([401, 503]).toContain(objRes.status);
  });
});
