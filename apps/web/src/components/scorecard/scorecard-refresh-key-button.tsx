"use client";

import type { FetchJobStatusResponse } from "@repo/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, RefreshCw } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiHttp, extractApiError } from "@/lib/http";

export function ScorecardRefreshKeyButton({
  submissionId,
}: {
  submissionId: string;
}) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState("");
  const [jobId, setJobId] = useState<string | null>(null);

  const jobQuery = useQuery({
    queryKey: ["final-key-refresh-job", jobId],
    queryFn: () =>
      apiHttp<FetchJobStatusResponse>(`/api/submissions/jobs/${jobId}`),
    enabled: Boolean(jobId),
    refetchInterval: (q) => {
      const data = q.state.data;
      if (!data) return 2_000;
      if (data.status === "COMPLETED" || data.status === "FAILED") return false;
      return 3_000;
    },
  });

  useEffect(() => {
    const data = jobQuery.data;
    if (!data) return;
    if (data.status === "COMPLETED") {
      setJobId(null);
      setOpen(false);
      setUrl("");
      toast.success(
        "Checked official answer key — scorecard refreshed automatically.",
      );
      void queryClient.invalidateQueries({
        queryKey: ["public", "scorecard", submissionId],
      });
    } else if (data.status === "FAILED") {
      setJobId(null);
      toast.error(
        data.lastError ||
          "Could not reach the official answer-key portal right now.",
      );
    }
  }, [jobQuery.data, queryClient, submissionId]);

  const refreshMutation = useMutation({
    mutationFn: () =>
      apiHttp<{ queued: boolean; jobId?: string; message?: string }>(
        `/api/submissions/${encodeURIComponent(submissionId)}/refresh-final-key`,
        {
          method: "POST",
          body: url.trim() ? { url: url.trim() } : {},
        },
      ),
    onSuccess: (res) => {
      if (res.queued && res.jobId) {
        setJobId(res.jobId);
        toast.info("Queued politely to check the official final answer key...");
        return;
      }
      toast.success("Scorecard refreshed.");
      setOpen(false);
      void queryClient.invalidateQueries({
        queryKey: ["public", "scorecard", submissionId],
      });
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  return (
    <>
      <motion.div
        whileHover={{ y: -1 }}
        whileTap={{ scale: 0.95 }}
        transition={{ type: "spring", stiffness: 520, damping: 28 }}
        className="min-w-0"
      >
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="group h-8.5 w-full justify-center gap-1.5 px-2 text-xs font-semibold hover:border-accent-border hover:bg-accent-soft/45 hover:text-accent-text sm:h-8 sm:w-auto sm:px-2.5"
          tooltip="Re-check the official portal for a revised or final answer key"
          onClick={() => setOpen(true)}
        >
          <RefreshCw
            className={
              refreshMutation.isPending || jobId
                ? "h-3.5 w-3.5 animate-spin text-accent"
                : "h-3.5 w-3.5 text-accent transition-transform duration-500 ease-[var(--ease-snappy)] group-hover:rotate-180"
            }
          />
          <span className="sm:hidden">Key Update</span>
          <span className="hidden sm:inline">Check Final Key Update</span>
        </Button>
      </motion.div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md">
          <DialogTitle>Check for Final Answer Key Update</DialogTitle>
          <DialogDescription>
            If SSC/RRB republished a revised or final answer key, leave blank to
            re-check your original link or paste the new official URL. Once
            confirmed by verified students, marks update automatically for your
            whole shift.
          </DialogDescription>

          <div className="mt-4 space-y-3">
            <div className="space-y-1">
              <Label htmlFor="final-key-url-input" className="text-xs">
                New Official URL (optional)
              </Label>
              <Input
                id="final-key-url-input"
                type="url"
                placeholder="https://ssc.gov.in/... (optional)"
                value={url}
                disabled={Boolean(jobId)}
                onChange={(e) => setUrl(e.target.value)}
              />
            </div>

            {jobId && (
              <div className="flex items-center gap-2 rounded-lg border border-accent-border bg-accent-soft px-3 py-2 text-xs text-accent-text">
                <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
                <span>
                  {jobQuery.data?.message ??
                    "Waiting politely in fetch queue..."}
                </span>
              </div>
            )}

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setOpen(false)}
              >
                Close
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={refreshMutation.isPending || Boolean(jobId)}
                onClick={() => refreshMutation.mutate()}
              >
                {refreshMutation.isPending || jobId ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Checking...
                  </>
                ) : (
                  <>
                    <RefreshCw className="h-3.5 w-3.5" />
                    Check Official Key
                  </>
                )}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
