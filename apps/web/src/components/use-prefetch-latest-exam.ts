"use client";

import type { LatestExamDetailDto, LatestExamListItemDto } from "@repo/shared";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { apiHttp } from "@/lib/http";

export const LATEST_EXAM_DETAIL_STALE_MS = 5 * 60_000;
export const LATEST_EXAM_DETAIL_GC_MS = 15 * 60_000;

export function fetchLatestExamDetailClient(slug: string) {
  return apiHttp<{
    item: LatestExamDetailDto;
    related: LatestExamListItemDto[];
  }>(`/api/public/latest-exams/${encodeURIComponent(slug)}`, {
    credentials: undefined,
  });
}

export function usePrefetchLatestExam() {
  const queryClient = useQueryClient();

  return useCallback(
    (slug: string) => {
      void queryClient.prefetchQuery({
        queryKey: ["public", "latest-exam-detail", slug],
        queryFn: () => fetchLatestExamDetailClient(slug),
        staleTime: LATEST_EXAM_DETAIL_STALE_MS,
        gcTime: LATEST_EXAM_DETAIL_GC_MS,
      });
    },
    [queryClient],
  );
}
