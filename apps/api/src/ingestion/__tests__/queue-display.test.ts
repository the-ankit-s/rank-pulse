import { describe, expect, it } from "bun:test";
import {
  formatAttemptLabel,
  getQueueErrorTip,
} from "../../../../web/src/components/admin/queue/queue-labels";

describe("queue-labels helpers", () => {
  it("formats round-1+ requeued attempts accurately instead of '1st try R1'", () => {
    expect(formatAttemptLabel(0, 0, 3)).toEqual({
      primary: "1st try",
      round: null,
    });
    expect(formatAttemptLabel(0, 1, 3)).toEqual({
      primary: "Retry queued",
      round: "R1",
    });
    expect(formatAttemptLabel(2, 0, 5)).toEqual({
      primary: "Retry 2/5",
      round: null,
    });
    expect(formatAttemptLabel(1, 2, 4)).toEqual({
      primary: "Retry 1/4",
      round: "R2",
    });
  });

  it("provides guidance for UPSTREAM_CONNECTION_RESET and references /admin/settings for timeouts", () => {
    expect(getQueueErrorTip("UPSTREAM_CONNECTION_RESET")).toContain(
      "TCP connection",
    );
    expect(getQueueErrorTip("FETCH_TIMEOUT")).toContain("/admin/settings");
  });
});
