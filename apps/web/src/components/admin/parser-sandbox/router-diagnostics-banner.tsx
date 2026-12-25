"use client";

import { useMutation } from "@tanstack/react-query";
import { CheckCircle2, Route, XCircle } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { adminApi, type ParserRouterTestResult } from "@/lib/admin-api";
import { extractApiError } from "@/lib/http";
import { useParserSandboxStore } from "@/stores/parser-sandbox-store";

export function RouterDiagnosticsBanner({
  examCycleId,
}: {
  examCycleId: string;
}) {
  const sampleHtml = useParserSandboxStore((s) => s.sampleHtml);
  const [result, setResult] = useState<ParserRouterTestResult | null>(null);

  const routerMutation = useMutation({
    mutationFn: () =>
      adminApi.testParserRouter({
        examCycleId,
        html: sampleHtml,
      }),
    onSuccess: (res) => {
      setResult(res);
      if (res.winner) {
        toast.success(
          `Router matched ${res.winner.variantKey} (${res.winner.strategyType})`,
        );
      } else {
        toast.error("No active variant matched this response sheet");
      }
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  if (!examCycleId) return null;

  return (
    <Card className="space-y-2.5 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Route className="h-4 w-4 text-accent" />
          <span className="text-xs font-semibold">Router Auto-Detect</span>
          {result && (
            <Badge
              variant={result.winner ? "safe" : "reach"}
              className="text-[10px] tabular-nums"
            >
              {result.winner
                ? `WINNER: ${result.winner.variantKey} (${result.totalDurationMs} ms)`
                : "No Match"}
            </Badge>
          )}
        </div>

        <Button
          size="sm"
          variant="outline"
          className="h-7 text-[11px]"
          disabled={!sampleHtml.trim() || routerMutation.isPending}
          onClick={() => routerMutation.mutate()}
        >
          {routerMutation.isPending ? "Scoring..." : "Test Router Auto-Detect"}
        </Button>
      </div>

      {result && result.diagnostics.length > 0 && (
        <div className="space-y-1">
          {result.diagnostics.map((d) => (
            <div
              key={d.variantId}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background px-2.5 py-1.5 text-[11px]"
            >
              <div className="flex min-w-0 items-center gap-1.5">
                {d.succeeded ? (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                ) : (
                  <XCircle className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                )}
                <span className="font-mono font-semibold">{d.variantKey}</span>
                <Badge variant="neutral" className="font-mono text-[10px]">
                  {d.strategyType}
                </Badge>
                <span className="text-[10px] text-muted-foreground">
                  P{d.priority} · v{d.version}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] tabular-nums">
                {d.fingerprintScore !== null ? (
                  <Badge variant={d.succeeded ? "safe" : "info"}>
                    score {d.fingerprintScore}
                  </Badge>
                ) : (
                  <span className="text-rose-600">
                    {d.disqualifiedReason ?? "Disqualified"}
                  </span>
                )}
                {d.attempted && d.error && (
                  <span className="max-w-xs truncate text-amber-700 dark:text-amber-300">
                    {d.error}
                  </span>
                )}
                {d.attempted && <span>{d.durationMs}ms</span>}
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
