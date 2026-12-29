import type { QueryClient, QueryKey } from "@tanstack/react-query";
import { toast } from "sonner";
import { extractApiError } from "@/lib/http";

export interface OptimisticContext<T> {
  previous: Array<[QueryKey, T | undefined]>;
}

/**
 * Reusable TanStack Query helper for safe, reversible admin UI mutations.
 * Flow: cancel in-flight reads -> snapshot matching caches -> patch optimistically
 * -> automatically roll back & toast on server error -> invalidate on settle.
 *
 * Strictly do NOT use for immutable version publishes, rollbacks, scores/ranks,
 * quarantine APPROVE, ingestion, passcode resets, exports, or cycle deletions.
 */
export function createOptimisticCachePatch<TData, TVars>(options: {
  queryClient: QueryClient;
  queryKey: QueryKey;
  patch: (old: TData, variables: TVars) => TData;
  invalidateKeys?: QueryKey[];
  errorPrefix?: string;
}) {
  return {
    onMutate: async (variables: TVars): Promise<OptimisticContext<TData>> => {
      await options.queryClient.cancelQueries({ queryKey: options.queryKey });
      const previous = options.queryClient.getQueriesData<TData>({
        queryKey: options.queryKey,
      });
      options.queryClient.setQueriesData<TData>(
        { queryKey: options.queryKey },
        (old) => (old === undefined ? old : options.patch(old, variables)),
      );
      return { previous };
    },
    onError: (
      err: unknown,
      _variables: TVars,
      context?: OptimisticContext<TData>,
    ) => {
      if (context?.previous) {
        for (const [key, data] of context.previous) {
          options.queryClient.setQueryData(key, data);
        }
      }
      const msg = extractApiError(err).message;
      toast.error(options.errorPrefix ? `${options.errorPrefix}: ${msg}` : msg);
    },
    onSettled: () => {
      void options.queryClient.invalidateQueries({
        queryKey: options.queryKey,
      });
      if (options.invalidateKeys) {
        for (const key of options.invalidateKeys) {
          void options.queryClient.invalidateQueries({ queryKey: key });
        }
      }
    },
  };
}
