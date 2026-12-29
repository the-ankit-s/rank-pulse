"use client";

import { useMutation } from "@tanstack/react-query";
import { format } from "date-fns";
import {
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  FileCode2,
  Globe,
  Plus,
  Upload,
  X,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { adminApi, type QuarantineRow } from "@/lib/admin-api";
import { extractApiError } from "@/lib/http";
import {
  type LoadedSampleFile,
  useParserSandboxStore,
} from "@/stores/parser-sandbox-store";

const MAX_COMBINED_BYTES = 2 * 1024 * 1024;
const MAX_MULTI_FILES = 4;

interface SampleInputBarProps {
  examCycleId: string;
  captures: QuarantineRow[];
  onAddAsFixture: () => void;
}

export function SampleInputBar({
  examCycleId,
  captures,
  onAddAsFixture,
}: SampleInputBarProps) {
  const sampleHtml = useParserSandboxStore((s) => s.sampleHtml);
  const sampleFiles = useParserSandboxStore((s) => s.sampleFiles);
  const sampleSourceLabel = useParserSandboxStore((s) => s.sampleSourceLabel);
  const sampleExpanded = useParserSandboxStore((s) => s.sampleExpanded);
  const autoPreview = useParserSandboxStore((s) => s.autoPreview);
  const draftFetch = useParserSandboxStore((s) => s.draftProfile.fetch);
  const fixtures = useParserSandboxStore((s) => s.fixtures);
  const setSampleHtml = useParserSandboxStore((s) => s.setSampleHtml);
  const setSampleFiles = useParserSandboxStore((s) => s.setSampleFiles);
  const setSampleExpanded = useParserSandboxStore((s) => s.setSampleExpanded);
  const setAutoPreview = useParserSandboxStore((s) => s.setAutoPreview);

  const [liveUrl, setLiveUrl] = useState("");
  const [lastFetchMeta, setLastFetchMeta] = useState<{
    status: number;
    byteLength: number;
    durationMs: number;
  } | null>(null);

  const fetchLiveMutation = useMutation({
    mutationFn: () =>
      adminApi.testFetchParserUrl({
        url: liveUrl.trim(),
        fetch: draftFetch,
        ...(examCycleId ? { examCycleId } : {}),
      }),
    onSuccess: (res) => {
      if (res.ok && res.html) {
        setSampleHtml(
          res.html,
          `Live URL: ${res.status ?? 200} OK · ${Math.round((res.byteLength ?? res.html.length) / 1024)} KB · ${res.durationMs} ms`,
        );
        setLastFetchMeta({
          status: res.status ?? 200,
          byteLength: res.byteLength ?? res.html.length,
          durationMs: res.durationMs,
        });
        setSampleExpanded(false);
        toast.success(
          `Fetched ${Math.round((res.byteLength ?? 0) / 1024)} KB in ${res.durationMs} ms`,
        );
      } else {
        toast.error(res.error || "Live URL fetch failed");
      }
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const loadCaptureMutation = useMutation({
    mutationFn: async (capture: QuarantineRow) => {
      const html = await adminApi.readFailedCaptureHtmlText(capture.id);
      return { capture, html };
    },
    onSuccess: ({ capture, html }) => {
      setSampleHtml(
        html,
        `Capture: ${capture.rollNumber ?? capture.id.slice(0, 8)} (${Math.round(html.length / 1024)} KB)`,
      );
      setSampleExpanded(false);
      toast.success("Loaded full unstripped capture into Sandbox");
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const handleFilesUpload = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const selected = Array.from(fileList);
    if (selected.length > MAX_MULTI_FILES) {
      toast.error(
        `Select at most ${MAX_MULTI_FILES} HTML files (PART-A..PART-D)`,
      );
      return;
    }
    const invalid = selected.find(
      (f) =>
        !f.name.toLowerCase().endsWith(".html") &&
        !f.name.toLowerCase().endsWith(".htm"),
    );
    if (invalid) {
      toast.error(`"${invalid.name}" is not a .html or .htm file`);
      return;
    }
    const totalBytes = selected.reduce((sum, f) => sum + f.size, 0);
    if (totalBytes > MAX_COMBINED_BYTES) {
      toast.error("Combined HTML files exceed the 2 MB limit");
      return;
    }

    const sorted = [...selected].sort((a, b) => a.name.localeCompare(b.name));
    const loaded: LoadedSampleFile[] = await Promise.all(
      sorted.map(async (f) => ({
        name: f.name,
        size: f.size,
        html: await f.text(),
      })),
    );
    setSampleFiles(loaded);
    setSampleExpanded(false);
    toast.success(
      loaded.length === 1
        ? `Loaded ${loaded[0]?.name}`
        : `Loaded & merged ${loaded.length} part files (${Math.round(totalBytes / 1024)} KB)`,
    );
  };

  const totalBytes = sampleFiles.reduce((sum, f) => sum + f.size, 0);

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5">
        <button
          type="button"
          onClick={() => setSampleExpanded(!sampleExpanded)}
          className="flex min-w-0 items-center gap-2 text-left text-xs font-medium hover:text-accent"
        >
          <FileCode2 className="h-3.5 w-3.5 shrink-0 text-accent" />
          <span className="font-semibold">Sample Sheet</span>
          <Badge
            variant={sampleHtml ? "safe" : "neutral"}
            className="max-w-[320px] truncate font-mono text-[10px]"
          >
            {sampleSourceLabel}
          </Badge>
          {sampleExpanded ? (
            <ChevronUp className="h-3.5 w-3.5 text-muted-foreground" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
          )}
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-border bg-background px-2 py-0.5 text-[11px] font-medium">
            <input
              type="checkbox"
              checked={autoPreview}
              onChange={(e) => setAutoPreview(e.target.checked)}
              className="accent-accent"
            />
            Auto-Preview
          </label>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-6 gap-1 px-2 text-[11px]"
            disabled={!sampleHtml.trim()}
            onClick={onAddAsFixture}
          >
            <Plus className="h-3 w-3" />
            Fixture
          </Button>
        </div>
      </div>

      {sampleFiles.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 border-t border-border/60 bg-surface-muted/20 px-3 py-1.5">
          {sampleFiles.map((file, idx) => (
            <span
              key={`${file.name}-${file.size}`}
              className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-2 py-0.5 font-mono text-[10px]"
            >
              <span className="max-w-[180px] truncate">{file.name}</span>
              <span className="text-muted-foreground tabular-nums">
                {Math.round(file.size / 1024)} KB
              </span>
              <button
                type="button"
                aria-label={`Remove ${file.name}`}
                onClick={() =>
                  setSampleFiles(sampleFiles.filter((_, i) => i !== idx))
                }
              >
                <X className="h-3 w-3 text-muted-foreground hover:text-danger" />
              </button>
            </span>
          ))}
          <span className="ml-auto font-mono text-[10px] text-muted-foreground tabular-nums">
            {Math.round(totalBytes / 1024)} KB / 2048 KB
          </span>
        </div>
      )}

      {sampleExpanded && (
        <div className="border-t border-border bg-surface-muted/30 p-3">
          <Tabs defaultValue="upload" className="space-y-2.5">
            <TabsList className="grid w-full grid-cols-2 sm:grid-cols-4">
              <TabsTrigger value="upload" className="gap-1 text-xs">
                <Upload className="h-3 w-3" />
                Upload .html
              </TabsTrigger>
              <TabsTrigger value="paste" className="gap-1 text-xs">
                <ClipboardPaste className="h-3 w-3" />
                Paste HTML
              </TabsTrigger>
              <TabsTrigger value="url" className="gap-1 text-xs">
                <Globe className="h-3 w-3" />
                Test Live URL
              </TabsTrigger>
              <TabsTrigger value="saved" className="gap-1 text-xs">
                <FileCode2 className="h-3 w-3" />
                Saved / Captures
              </TabsTrigger>
            </TabsList>

            <TabsContent value="upload">
              <label className="flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-border bg-background px-4 py-6 text-center transition-colors hover:border-accent/60">
                <Upload className="h-5 w-5 text-muted-foreground" />
                <span className="mt-1.5 text-xs font-medium">
                  Select 1 file (TCS iON) or all 4 PART-A..D files (SSC
                  Eduquity)
                </span>
                <span className="mt-0.5 text-[11px] text-muted-foreground">
                  Up to 4 `.html` / `.htm` files, combined &lt;= 2 MB. Full
                  unstripped student metadata stays private.
                </span>
                <input
                  type="file"
                  accept=".html,.htm,text/html"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    void handleFilesUpload(e.target.files);
                    e.target.value = "";
                  }}
                />
              </label>
            </TabsContent>

            <TabsContent value="paste">
              <Textarea
                id="parser-sample-html"
                aria-label="Paste raw student response sheet HTML"
                className="min-h-28 font-mono text-xs"
                placeholder="Paste complete unstripped student response-sheet HTML here (<= 2 MB)..."
                value={sampleHtml}
                onChange={(e) =>
                  setSampleHtml(
                    e.target.value,
                    e.target.value.trim()
                      ? `Pasted HTML (${Math.round(e.target.value.length / 1024)} KB)`
                      : "No sample loaded",
                  )
                }
              />
            </TabsContent>

            <TabsContent value="url" className="space-y-2">
              <form
                className="flex flex-wrap items-center gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (liveUrl.trim()) fetchLiveMutation.mutate();
                }}
              >
                <Input
                  id="parser-live-url"
                  aria-label="Test live response-sheet URL"
                  className="h-8 flex-1 font-mono text-xs"
                  placeholder="https://sscexams.cbexams.com/.../ViewCandResponse.aspx?enckey=..."
                  value={liveUrl}
                  onChange={(e) => setLiveUrl(e.target.value)}
                />
                <Button
                  type="submit"
                  size="sm"
                  className="h-8"
                  disabled={!liveUrl.trim() || fetchLiveMutation.isPending}
                >
                  {fetchLiveMutation.isPending ? "Fetching..." : "Fetch"}
                </Button>
              </form>
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                <span>
                  Uses draft `allowedHosts` (
                  {draftFetch.allowedHosts.length > 0
                    ? draftFetch.allowedHosts.join(", ")
                    : "none set — add host in Fetch tab"}
                  ) with strict SSRF &amp; private-IP protection.
                </span>
                {lastFetchMeta && (
                  <Badge variant="safe" className="tabular-nums">
                    HTTP {lastFetchMeta.status} ·{" "}
                    {Math.round(lastFetchMeta.byteLength / 1024)} KB ·{" "}
                    {lastFetchMeta.durationMs} ms
                  </Badge>
                )}
              </div>
            </TabsContent>

            <TabsContent value="saved" className="space-y-2">
              <div className="grid gap-2 md:grid-cols-2">
                <div className="space-y-1.5 rounded-lg border border-border bg-background p-2.5">
                  <p className="text-[11px] font-semibold text-muted-foreground">
                    Loaded Fixtures ({fixtures.length})
                  </p>
                  {fixtures.length === 0 ? (
                    <p className="text-[11px] text-muted-foreground">
                      No fixtures added yet.
                    </p>
                  ) : (
                    <div className="max-h-32 space-y-1 overflow-y-auto">
                      {fixtures.map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => {
                            setSampleHtml(f.html, `Fixture: ${f.id}`);
                            setSampleExpanded(false);
                          }}
                          className="flex w-full items-center justify-between rounded px-2 py-1 text-left text-[11px] hover:bg-surface-muted"
                        >
                          <span className="font-mono font-medium">{f.id}</span>
                          <span className="text-muted-foreground">
                            {f.expectedQuestionCount} Qs
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-1.5 rounded-lg border border-border bg-background p-2.5">
                  <p className="text-[11px] font-semibold text-muted-foreground">
                    Failed Captures ({captures.length})
                  </p>
                  {captures.length === 0 ? (
                    <p className="text-[11px] text-muted-foreground">
                      No failed HTML captures recorded.
                    </p>
                  ) : (
                    <div className="max-h-32 space-y-1 overflow-y-auto">
                      {captures.slice(0, 10).map((cap) => (
                        <button
                          key={cap.id}
                          type="button"
                          disabled={loadCaptureMutation.isPending}
                          onClick={() => loadCaptureMutation.mutate(cap)}
                          className="flex w-full items-center justify-between rounded px-2 py-1 text-left text-[11px] hover:bg-surface-muted"
                        >
                          <span className="truncate font-mono font-medium">
                            {cap.rollNumber ?? cap.id.slice(0, 8)}
                          </span>
                          <span className="shrink-0 text-muted-foreground tabular-nums">
                            {format(new Date(cap.createdAt), "dd MMM, HH:mm")}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </TabsContent>
          </Tabs>
        </div>
      )}
    </Card>
  );
}
