import type { PublicSiteConfigDto } from "@repo/shared";
import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
} from "@tanstack/react-query";
import { apiHttp } from "../http";
import { publicApi } from "./client";

export function usePublicExamCycles() {
  return useQuery({
    queryKey: ["public", "exam-cycles"],
    queryFn: publicApi.listExamCycles,
    staleTime: 5 * 60_000,
    gcTime: 10 * 60_000,
  });
}

export function usePublicLeaderboard(
  slugOrId: string,
  params: {
    page: number;
    limit: number;
    category: string;
    shift: string;
    q: string;
    view: "raw" | "normalized";
    selfId?: string;
  },
  enabled: boolean,
) {
  return useQuery({
    queryKey: ["public", "leaderboard", slugOrId, params],
    queryFn: () => publicApi.getLeaderboard(slugOrId, params),
    enabled: Boolean(slugOrId) && enabled,
    staleTime: 30_000,
    gcTime: 5 * 60_000,
    placeholderData: keepPreviousData,
  });
}

export function useInfinitePublicLeaderboard(
  slugOrId: string,
  params: {
    limit: number;
    category: string;
    shift: string;
    q: string;
    view: "raw" | "normalized";
    selfId?: string;
  },
  enabled: boolean,
) {
  return useInfiniteQuery({
    queryKey: ["public", "leaderboard-infinite", slugOrId, params],
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      publicApi.getLeaderboard(slugOrId, {
        ...params,
        page: pageParam,
      }),
    getNextPageParam: (lastPage) =>
      lastPage.page < lastPage.totalPages ? lastPage.page + 1 : undefined,
    enabled: Boolean(slugOrId) && enabled,
    staleTime: 30_000,
    gcTime: 5 * 60_000,
  });
}

export function usePublicSiteConfig() {
  return useQuery({
    queryKey: ["public", "site-config"],
    queryFn: () => apiHttp<PublicSiteConfigDto>("/api/public/site-config"),
    staleTime: 5 * 60_000,
  });
}

export function useLiveScorecard(
  submissionId: string,
  params?: {
    view?: "raw" | "normalized";
  },
) {
  return useQuery({
    queryKey: ["public", "scorecard", submissionId, params?.view ?? "raw"],
    queryFn: () => publicApi.getScorecard(submissionId, params),
    enabled: Boolean(submissionId),
    staleTime: 60_000,
    gcTime: 5 * 60_000,
    placeholderData: keepPreviousData,
    retry: 1,
    refetchIntervalInBackground: false,
    refetchInterval: (query) => {
      const d = query.state.data;
      if (d?.submission?.isPartial) {
        return query.state.dataUpdateCount < 4 ? 3_000 : 5_000;
      }
      if (d?.pendingProfileChangeRequest) {
        return 15_000;
      }
      return false;
    },
  });
}
