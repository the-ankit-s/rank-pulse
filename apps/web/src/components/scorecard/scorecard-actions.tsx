"use client";

import type { SubmissionOutcome } from "@repo/shared";
import { Copy, Download, Share2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

export function ScorecardActions({
  submission,
}: {
  submission: SubmissionOutcome;
}) {
  async function handleCopyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast.success("Scorecard link copied to clipboard");
    } catch {
      toast.error("Could not copy link");
    }
  }

  function handleDownload() {
    const blob = new Blob([JSON.stringify(submission, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `scorecard-${submission.metadata.rollNumber}.json`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success("Scorecard JSON downloaded");
  }

  async function handleShare() {
    const url = window.location.href;
    const text = `${submission.metadata.candidateName} — ${submission.metadata.examSubject} | Score: ${submission.score.totalScore}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: "Rank Mitra Scorecard", text, url });
        toast.success("Scorecard shared");
        return;
      } catch {
        // Fallback to copy link if user cancels or share unavailable
      }
    }
    await handleCopyLink();
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="outline" size="sm" onClick={() => void handleCopyLink()}>
        <Copy className="h-3.5 w-3.5" />
        Copy Link
      </Button>
      <Button variant="outline" size="sm" onClick={handleDownload}>
        <Download className="h-3.5 w-3.5" />
        Download
      </Button>
      <Button variant="default" size="sm" onClick={() => void handleShare()}>
        <Share2 className="h-3.5 w-3.5" />
        Share
      </Button>
    </div>
  );
}
