import { describe, expect, it } from "bun:test";
import {
  buildStatusMessage,
  computeSiblingConcurrency,
} from "../worker/progress";

describe("progressive section messaging & sibling concurrency", () => {
  it("explains clearly when PART-A alone is loaded without candidate metadata yet", () => {
    expect(
      buildStatusMessage({
        status: "FETCHING",
        position: 0,
        hostState: "CLOSED",
        attemptCount: 0,
        loadedParts: 1,
        totalParts: 4,
        hasSubmission: false,
      }),
    ).toBe(
      "Loaded 1 of 4 sections safely — waiting for the next section with your Roll No. & Name before opening your scorecard.",
    );

    expect(
      buildStatusMessage({
        status: "REQUEUED",
        position: 0,
        hostState: "CLOSED",
        attemptCount: 0,
        loadedParts: 2,
        totalParts: 4,
        hasSubmission: true,
      }),
    ).toBe(
      "Loaded 2 of 4 sections — fetching remaining sections automatically from SSC.",
    );
  });

  it("caps sibling concurrency at 2 when healthy and drops to 1 when degraded or OPEN", () => {
    expect(
      computeSiblingConcurrency({
        breakerState: "CLOSED",
        currentConcurrency: 5,
        remainingCount: 3,
      }),
    ).toBe(2);

    expect(
      computeSiblingConcurrency({
        breakerState: "CLOSED",
        currentConcurrency: 1,
        remainingCount: 3,
      }),
    ).toBe(1);

    expect(
      computeSiblingConcurrency({
        breakerState: "CLOSED",
        currentConcurrency: 5,
        remainingCount: 1,
      }),
    ).toBe(1);

    expect(
      computeSiblingConcurrency({
        breakerState: "OPEN",
        currentConcurrency: 5,
        remainingCount: 3,
      }),
    ).toBe(1);

    expect(
      computeSiblingConcurrency({
        breakerState: "HALF_OPEN",
        currentConcurrency: 5,
        remainingCount: 3,
      }),
    ).toBe(1);

    expect(
      computeSiblingConcurrency({
        breakerState: "CLOSED",
        currentConcurrency: 5,
        remainingCount: 0,
      }),
    ).toBe(0);
  });
});
