import { useQuery } from "@tanstack/react-query";
import { examCyclesAdminApi } from "./exam-cycles";

export function useAdminExamCycles(enabled = true) {
  return useQuery({
    queryKey: ["admin", "exam-cycles"],
    queryFn: examCyclesAdminApi.listExamCycles,
    enabled,
  });
}

export function useAdminOverview(
  examCycleId: string,
  enabled = true,
  refetchIntervalMs: number | false = 30_000,
) {
  return useQuery({
    queryKey: ["admin", "overview", examCycleId],
    queryFn: () => examCyclesAdminApi.getOverview(examCycleId),
    enabled: enabled && Boolean(examCycleId),
    refetchInterval: refetchIntervalMs === 0 ? false : refetchIntervalMs,
  });
}
