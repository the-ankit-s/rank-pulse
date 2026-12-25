"use client";

import type { PickedElementMessage } from "@repo/shared";
import { Crosshair, ShieldCheck, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  buildInspectorSrcDoc,
  parsePickedElementEvent,
} from "@/lib/dom-inspector-sanitize";
import {
  formatPickerTarget,
  useParserSandboxStore,
} from "@/stores/parser-sandbox-store";

export function DomInspectorFrame() {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const sampleHtml = useParserSandboxStore((s) => s.sampleHtml);
  const activePickerField = useParserSandboxStore((s) => s.activePickerField);
  const setActivePickerField = useParserSandboxStore(
    (s) => s.setActivePickerField,
  );
  const applyPickedSelector = useParserSandboxStore(
    (s) => s.applyPickedSelector,
  );

  const [picked, setPicked] = useState<PickedElementMessage | null>(null);

  const srcDoc = useMemo(() => {
    if (!sampleHtml.trim()) return "";
    return buildInspectorSrcDoc(sampleHtml);
  }, [sampleHtml]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const validated = parsePickedElementEvent(
        event,
        iframeRef.current?.contentWindow,
      );
      if (!validated) return;
      setPicked(validated);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  if (!sampleHtml.trim()) {
    return (
      <Card className="p-10 text-center text-xs text-muted-foreground">
        Load a sample response sheet above to inspect elements inside a safe
        read-only sandboxed iframe (`sandbox="allow-scripts"`, no
        `allow-same-origin`).
      </Card>
    );
  }

  const bindCandidate = (type: "css" | "xpath", expr: string) => {
    if (!activePickerField) {
      toast.info(
        "Click 'Pick in Sheet' on a field in the Visual Builder first",
      );
      return;
    }
    applyPickedSelector(activePickerField, { type, expr }, "prepend");
    toast.success(
      `Bound ${type.toUpperCase()} selector to ${formatPickerTarget(activePickerField)}`,
    );
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface-muted/40 px-3 py-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" />
          <span className="font-medium">
            {activePickerField ? (
              <>
                Picking for{" "}
                <code className="rounded bg-blue-100 px-1.5 py-0.5 font-mono text-[11px] text-blue-800 dark:bg-blue-950 dark:text-blue-200">
                  {formatPickerTarget(activePickerField)}
                </code>
              </>
            ) : (
              "Click any element to generate CSS & XPath selectors"
            )}
          </span>
          <Badge variant="safe" className="text-[10px]">
            sandbox: allow-scripts only
          </Badge>
        </div>

        {activePickerField && (
          <Button
            size="sm"
            variant="ghost"
            className="h-6 px-2 text-[11px]"
            onClick={() => setActivePickerField(null)}
          >
            <X className="h-3 w-3" />
            Cancel
          </Button>
        )}
      </div>

      {picked && (
        <Card className="space-y-2 border-emerald-200 bg-emerald-50/40 p-3 text-xs dark:border-emerald-900 dark:bg-emerald-950/20">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Crosshair className="h-3.5 w-3.5 text-emerald-600" />
              <span className="font-mono font-semibold">
                &lt;{picked.tag}&gt;
              </span>
              {picked.hasBgColor && (
                <Badge variant="info" className="font-mono text-[10px]">
                  bgcolor=&quot;{picked.hasBgColor}&quot;
                </Badge>
              )}
              {picked.imageSrc && (
                <Badge
                  variant="neutral"
                  className="max-w-44 truncate font-mono text-[10px]"
                >
                  img: {picked.imageSrc}
                </Badge>
              )}
            </div>
            {picked.textPreview && (
              <span className="max-w-xs truncate text-[11px] text-muted-foreground">
                &ldquo;{picked.textPreview}&rdquo;
              </span>
            )}
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            <div className="space-y-1">
              <p className="text-[10px] font-semibold text-muted-foreground uppercase">
                CSS Candidates (click to bind)
              </p>
              <div className="flex flex-wrap gap-1">
                {picked.cssCandidates.map((expr) => (
                  <button
                    key={`css:${expr}`}
                    type="button"
                    onClick={() => bindCandidate("css", expr)}
                    className="max-w-full truncate rounded border border-border bg-background px-2 py-1 font-mono text-[11px] transition-colors hover:border-blue-500 hover:bg-blue-50 dark:hover:bg-blue-950/40"
                  >
                    {expr}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <p className="text-[10px] font-semibold text-muted-foreground uppercase">
                XPath Candidates (click to bind)
              </p>
              <div className="flex flex-wrap gap-1">
                {picked.xpathCandidates.map((expr) => (
                  <button
                    key={`xp:${expr}`}
                    type="button"
                    onClick={() => bindCandidate("xpath", expr)}
                    className="max-w-full truncate rounded border border-border bg-background px-2 py-1 font-mono text-[11px] transition-colors hover:border-blue-500 hover:bg-blue-50 dark:hover:bg-blue-950/40"
                  >
                    {expr}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </Card>
      )}

      <div className="overflow-hidden rounded-xl border border-border bg-white shadow-inner">
        <iframe
          ref={iframeRef}
          title="Safe Sandboxed Response Sheet DOM Inspector"
          srcDoc={srcDoc}
          sandbox="allow-scripts"
          className="h-[34rem] w-full border-0 bg-white"
        />
      </div>
    </div>
  );
}
