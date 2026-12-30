import type {
  ProfileChangeRequestInput,
  ProfileDetailsSnapshot,
} from "@repo/shared";
import { apiHttp } from "../http";
import type {
  CompareScorecardsResponse,
  LeaderboardPageResponse,
  LiveScorecardResponse,
  PublicExamCycle,
  SharedScorecardSummary,
} from "./types";

export const publicApi = {
  listExamCycles: () =>
    apiHttp<{ examCycles: PublicExamCycle[] }>("/api/public/exam-cycles"),
  getExamCycle: (slugOrId: string) =>
    apiHttp<{ examCycle: PublicExamCycle }>(
      `/api/public/exam-cycles/${encodeURIComponent(slugOrId)}`,
    ),
  getScorecard: (
    submissionId: string,
    params?: {
      view?: "raw" | "normalized";
    },
  ) =>
    apiHttp<LiveScorecardResponse>(
      `/api/public/scorecards/${encodeURIComponent(submissionId)}`,
      { query: params },
    ),
  getSharedScorecard: (token: string) =>
    apiHttp<SharedScorecardSummary>(
      `/api/public/shared/${encodeURIComponent(token)}`,
    ),
  compareSharedScorecards: (tokens: string[]) =>
    apiHttp<CompareScorecardsResponse>("/api/public/compare", {
      query: { tokens: tokens.join(",") },
    }),
  getLeaderboard: (
    slugOrId: string,
    params: {
      page?: number;
      limit?: number;
      category?: string;
      shift?: string;
      q?: string;
      view?: "raw" | "normalized";
      selfId?: string;
    },
  ) =>
    apiHttp<LeaderboardPageResponse>(
      `/api/public/leaderboard/${encodeURIComponent(slugOrId)}`,
      { query: params },
    ),
  requestProfileChange: (
    submissionId: string,
    body: ProfileChangeRequestInput,
    idempotencyKey?: string,
  ) =>
    apiHttp<
      | {
          status: "AUTO_APPROVED";
          reason: string;
          updatedDetails: ProfileDetailsSnapshot;
        }
      | {
          status: "PENDING";
          requestId: string;
          reason: string;
        }
    >(
      `/api/submissions/${encodeURIComponent(submissionId)}/request-profile-change`,
      {
        method: "POST",
        body,
        ...(idempotencyKey
          ? { headers: { "Idempotency-Key": idempotencyKey } }
          : {}),
      },
    ),
};
