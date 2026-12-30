import type {
  ClaimSubmissionInput,
  MeProfileChangeRequestDto,
  MeProfileDto,
  MeSubmissionSummaryDto,
} from "@repo/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiHttp, resolveApiBaseUrl } from "@/lib/http";

export const accountApi = {
  getProfile: () => apiHttp<MeProfileDto>("/api/me/profile"),
  getSubmissions: () =>
    apiHttp<{ submissions: MeSubmissionSummaryDto[] }>("/api/me/submissions"),
  getChangeRequests: () =>
    apiHttp<{ requests: MeProfileChangeRequestDto[] }>(
      "/api/me/profile-change-requests",
    ),
  checkLocalUnclaimed: (ids: string[]) =>
    apiHttp<{ unclaimedIds: string[] }>(
      `/api/me/local-claim-check?ids=${encodeURIComponent(ids.slice(0, 10).join(","))}`,
    ),
  claimSubmission: (input: ClaimSubmissionInput) =>
    apiHttp<{
      claimed: boolean;
      alreadyOwned: boolean;
      submissionId: string;
      claimMethod?: string;
      warning?: string;
    }>("/api/me/claim-submission", {
      method: "POST",
      body: input,
    }),
  getExportUrl: () => `${resolveApiBaseUrl()}/api/me/export`,
};

export function useMeProfile(enabled = true) {
  return useQuery({
    queryKey: ["me", "profile"],
    queryFn: accountApi.getProfile,
    enabled,
    staleTime: 30_000,
    retry: false,
  });
}

export function useMeSubmissions(enabled = true) {
  return useQuery({
    queryKey: ["me", "submissions"],
    queryFn: accountApi.getSubmissions,
    enabled,
    staleTime: 15_000,
    retry: false,
  });
}

export function useMeChangeRequests(enabled = true) {
  return useQuery({
    queryKey: ["me", "change-requests"],
    queryFn: accountApi.getChangeRequests,
    enabled,
    staleTime: 15_000,
    retry: false,
  });
}

export function useClaimSubmissionMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: accountApi.claimSubmission,
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: ["me"] });
      void qc.invalidateQueries({ queryKey: ["public", "shared-scorecard"] });
      if (res.submissionId) {
        void qc.invalidateQueries({
          queryKey: ["public", "scorecard", res.submissionId],
        });
      }
    },
  });
}
