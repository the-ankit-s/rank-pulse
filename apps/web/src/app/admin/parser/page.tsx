"use client";

import type { ParserFixtureCase, ParserProfileConfig } from "@repo/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import {
  CheckCircle2,
  Download,
  Play,
  RotateCcw,
  Upload,
  XCircle,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import {
  RequireAdminSection,
  useAdminContext,
} from "@/components/admin/admin-shell";
import { VirtualTable } from "@/components/admin/virtual-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import {
  adminApi,
  type ParserRegressionResult,
  type ParserSandboxResult,
  type ParserVersionRow,
} from "@/lib/admin-api";
import { isSuperAdmin } from "@/lib/admin-rbac";
import { extractApiError } from "@/lib/http";

const STARTER_PROFILE: ParserProfileConfig = {
  schemaVersion: 1,
  fetch: { allowedHosts: [], timeoutMs: 10000, allowedHeaders: {} },
  metadata: {
    candidateName: {
      selectors: [{ type: "css", expr: ".name" }],
      regexGroup: 1,
    },
    rollNumber: { selectors: [{ type: "css", expr: ".roll" }], regexGroup: 1 },
    dob: { selectors: [{ type: "css", expr: ".dob" }], regexGroup: 1 },
    examDate: { selectors: [{ type: "css", expr: ".date" }], regexGroup: 1 },
    examTime: { selectors: [{ type: "css", expr: ".time" }], regexGroup: 1 },
    venue: { selectors: [{ type: "css", expr: ".venue" }], regexGroup: 1 },
    examSubject: {
      selectors: [{ type: "css", expr: ".subject" }],
      regexGroup: 1,
    },
  },
  questionBlock: {
    container: { selectors: [{ type: "css", expr: ".q" }], regexGroup: 1 },
    questionId: { selectors: [{ type: "css", expr: ".qid" }], regexGroup: 1 },
    section: { selectors: [{ type: "css", expr: ".sec" }], regexGroup: 1 },
    chosenOption: {
      selectors: [{ type: "css", expr: ".chosen" }],
      regexGroup: 1,
    },
    officialKey: { selectors: [{ type: "css", expr: ".key" }], regexGroup: 1 },
    optionTexts: { selectors: [{ type: "css", expr: ".opt" }], regexGroup: 1 },
    statusToken: {
      selectors: [{ type: "css", expr: ".status" }],
      regexGroup: 1,
    },
  },
  tokenMap: {
    right: ["Right"],
    wrong: ["Wrong"],
    unattempted: ["Unattempted"],
    bonus: ["Bonus"],
    dropped: ["Dropped"],
  },
  sectionMap: {
    Quant: "Subject-1",
    Reasoning: "Subject-2",
    English: "Subject-3",
    GA: "Subject-4",
  },
  defaultSubject: "Subject-1",
  optionNormalizer: { trim: true, collapseWhitespace: true, caseFold: true },
  integrity: { requiredMarkers: [], rejectScriptTags: false },
};

function ParserSandboxContent() {
  const { user, selectedCycleId, selectedCycle, refetchCycles } =
    useAdminContext();
  const canPublish = isSuperAdmin(user.role);
  const queryClient = useQueryClient();

  const [profileJson, setProfileJson] = useState(
    JSON.stringify(STARTER_PROFILE, null, 2),
  );
  const [sampleHtml, setSampleHtml] = useState("");
  const [sandboxResult, setSandboxResult] =
    useState<ParserSandboxResult | null>(null);
  const [fixtures, setFixtures] = useState<ParserFixtureCase[]>([]);
  const [regressionResult, setRegressionResult] =
    useState<ParserRegressionResult | null>(null);
  const [publishNotes, setPublishNotes] = useState("");
  const [rollbackTarget, setRollbackTarget] = useState<ParserVersionRow | null>(
    null,
  );

  const { data: versionsData } = useQuery({
    queryKey: ["admin", "parser", "versions", selectedCycleId],
    queryFn: () => adminApi.listParserVersions(selectedCycleId),
    enabled: Boolean(selectedCycleId),
  });

  const { data: capturesData } = useQuery({
    queryKey: ["admin", "parser", "captures", selectedCycleId],
    queryFn: () => adminApi.listFailedCaptures(selectedCycleId || undefined),
  });

  const parseProfile = (): ParserProfileConfig | null => {
    try {
      return JSON.parse(profileJson) as ParserProfileConfig;
    } catch {
      toast.error("Parser profile JSON is invalid");
      return null;
    }
  };

  const sandboxMutation = useMutation({
    mutationFn: () => {
      const profile = parseProfile();
      if (!profile) throw new Error("Invalid profile JSON");
      if (!sampleHtml.trim()) throw new Error("Paste or upload an HTML sheet");
      return adminApi.runParserSandbox(profile, sampleHtml);
    },
    onSuccess: (res) => {
      setSandboxResult(res);
      toast.success(`Parsed ${res.questionCount ?? 0} questions`);
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const regressionMutation = useMutation({
    mutationFn: () => {
      const profile = parseProfile();
      if (!profile) throw new Error("Invalid profile JSON");
      if (fixtures.length < 5) {
        throw new Error("Load at least 5 regression fixtures (max 10)");
      }
      return adminApi.runParserRegression(profile, fixtures);
    },
    onSuccess: (res) => {
      setRegressionResult(res);
      toast.success(`Regression passed: ${res.passCount}/${res.totalCount}`);
    },
    onError: (err) => {
      toast.error(extractApiError(err).message);
    },
  });

  const publishMutation = useMutation({
    mutationFn: () => {
      const profile = parseProfile();
      if (!profile) throw new Error("Invalid profile JSON");
      return adminApi.publishParser({
        examCycleId: selectedCycleId,
        profile,
        fixtures,
        notes: publishNotes || undefined,
      });
    },
    onSuccess: (res) => {
      toast.success(
        `Published parser v${res.parserProfile.version} (${res.regression.passCount}/${res.regression.totalCount})`,
      );
      void queryClient.invalidateQueries({
        queryKey: ["admin", "parser", "versions", selectedCycleId],
      });
      refetchCycles();
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const rollbackMutation = useMutation({
    mutationFn: (targetVersion: number) =>
      adminApi.rollbackParser(selectedCycleId, targetVersion),
    onSuccess: (res) => {
      toast.success(`Rolled back parser to v${res.parserProfile.version}`);
      setRollbackTarget(null);
      void queryClient.invalidateQueries({
        queryKey: ["admin", "parser", "versions", selectedCycleId],
      });
      refetchCycles();
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const handleHtmlUpload = async (file?: File) => {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      toast.error("HTML file must be 2 MB or smaller");
      return;
    }
    const text = await file.text();
    setSampleHtml(text);
    toast.success(`Loaded ${file.name}`);
  };

  const addCurrentAsFixture = () => {
    if (!sampleHtml.trim()) {
      toast.error("Load sample HTML first");
      return;
    }
    if (fixtures.length >= 10) {
      toast.error("Maximum 10 fixtures allowed");
      return;
    }
    const expectedQuestionCount = sandboxResult?.questionCount ?? 1;
    setFixtures((prev) => [
      ...prev,
      {
        id: `fixture-${prev.length + 1}`,
        html: sampleHtml,
        expectedQuestionCount,
        expectedRollNumber: sandboxResult?.metadata?.rollNumber,
        expectedCandidateName: sandboxResult?.metadata?.candidateName,
      },
    ]);
    toast.success("Added fixture to regression suite");
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">
          Visual HTML Parser Sandbox
        </h1>
        <p className="text-xs text-muted-foreground">
          Test declarative CSS/XPath chains & token maps live with full
          unstripped student metadata, run 5–10 HTML regression fixtures, and
          publish/rollback immutable versions.
        </p>
      </div>

      <Tabs defaultValue="sandbox">
        <TabsList>
          <TabsTrigger value="sandbox">Live Sandbox</TabsTrigger>
          <TabsTrigger value="regression">
            Regression ({fixtures.length}/10)
          </TabsTrigger>
          <TabsTrigger value="versions">
            Versions ({versionsData?.versions.length ?? 0})
          </TabsTrigger>
          <TabsTrigger value="captures">
            Failed Captures ({capturesData?.captures.length ?? 0})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="sandbox" className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="space-y-2 p-4">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="parser-profile-json">
                  Declarative Profile JSON
                </Label>
                <Badge variant="neutral">schemaVersion: 1</Badge>
              </div>
              <Textarea
                id="parser-profile-json"
                className="min-h-80 font-mono text-xs"
                value={profileJson}
                onChange={(e) => setProfileJson(e.target.value)}
              />
            </Card>

            <Card className="space-y-2 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label htmlFor="parser-sample-html">
                  Student Response Sheet HTML (&lt;= 2 MB)
                </Label>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-border bg-surface px-2.5 py-1 text-xs font-medium hover:bg-surface-muted">
                  <Upload className="h-3.5 w-3.5" />
                  Upload .html
                  <input
                    type="file"
                    accept=".html,.htm,text/html"
                    className="hidden"
                    onChange={(e) => void handleHtmlUpload(e.target.files?.[0])}
                  />
                </label>
              </div>
              <Textarea
                id="parser-sample-html"
                className="min-h-80 font-mono text-xs"
                placeholder="Paste raw student response-sheet HTML here..."
                value={sampleHtml}
                onChange={(e) => setSampleHtml(e.target.value)}
              />
            </Card>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              onClick={() => sandboxMutation.mutate()}
              disabled={sandboxMutation.isPending}
            >
              <Play className="h-4 w-4" />
              {sandboxMutation.isPending ? "Testing..." : "Run Sandbox Preview"}
            </Button>
            <Button variant="outline" onClick={addCurrentAsFixture}>
              Add HTML as Fixture
            </Button>
          </div>

          {sandboxResult?.ok && sandboxResult.metadata && (
            <div className="space-y-4">
              <Card className="p-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold">
                    Unstripped Student Metadata (All 7 Fields)
                  </h2>
                  <Badge variant="safe">
                    {sandboxResult.questionCount} questions
                  </Badge>
                </div>
                <dl className="mt-3 grid gap-2 text-xs sm:grid-cols-2 lg:grid-cols-4">
                  {Object.entries(sandboxResult.metadata).map(([k, v]) => (
                    <div
                      key={k}
                      className="rounded-lg border border-border/70 bg-background p-2"
                    >
                      <dt className="text-[11px] text-muted-foreground">{k}</dt>
                      <dd className="mt-0.5 font-mono break-all">{v}</dd>
                    </div>
                  ))}
                </dl>
              </Card>

              <VirtualTable
                rows={sandboxResult.sampleQuestions ?? []}
                getRowKey={(q) => q.questionId}
                ariaLabel="Parsed sample questions"
                heightClassName="h-64"
                columns={[
                  {
                    key: "qid",
                    header: "Question ID",
                    width: "120px",
                    render: (q) => (
                      <span className="font-mono">{q.questionId}</span>
                    ),
                  },
                  {
                    key: "sub",
                    header: "Subject",
                    width: "100px",
                    render: (q) => q.normalizedSubject,
                  },
                  {
                    key: "chosen",
                    header: "Chosen",
                    width: "90px",
                    render: (q) => q.chosenOption || "—",
                  },
                  {
                    key: "key",
                    header: "Key",
                    width: "90px",
                    render: (q) => q.officialKey || "—",
                  },
                  {
                    key: "status",
                    header: "Status",
                    width: "110px",
                    render: (q) => (
                      <Badge
                        variant={
                          q.status === "RIGHT"
                            ? "safe"
                            : q.status === "WRONG"
                              ? "reach"
                              : q.status === "BONUS"
                                ? "info"
                                : "neutral"
                        }
                      >
                        {q.status}
                      </Badge>
                    ),
                  },
                ]}
              />
            </div>
          )}
        </TabsContent>

        <TabsContent value="regression" className="space-y-4">
          <Card className="space-y-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground">
                Hard publish gate: at least 5 HTML fixtures (max 10) must pass
                100% before publishing.
              </p>
              <Button
                onClick={() => regressionMutation.mutate()}
                disabled={fixtures.length < 5 || regressionMutation.isPending}
              >
                <Play className="h-4 w-4" />
                Run Regression Suite
              </Button>
            </div>

            <VirtualTable
              rows={fixtures}
              getRowKey={(f) => f.id}
              ariaLabel="Parser regression fixtures"
              heightClassName="h-56"
              emptyMessage="No fixtures loaded yet. Use 'Add HTML as Fixture' in the Live Sandbox tab."
              columns={[
                {
                  key: "id",
                  header: "Fixture ID",
                  width: "120px",
                  render: (f) => <span className="font-mono">{f.id}</span>,
                },
                {
                  key: "roll",
                  header: "Expected Roll",
                  width: "130px",
                  render: (f) => f.expectedRollNumber ?? "—",
                },
                {
                  key: "qcount",
                  header: "Expected Qs",
                  width: "100px",
                  render: (f) => f.expectedQuestionCount,
                },
                {
                  key: "result",
                  header: "Last Result",
                  width: "1fr",
                  render: (f) => {
                    const row = regressionResult?.results.find(
                      (r) => r.id === f.id,
                    );
                    if (!row)
                      return (
                        <span className="text-muted-foreground">Not run</span>
                      );
                    return row.passed ? (
                      <Badge variant="safe">
                        <CheckCircle2 className="h-3 w-3" /> PASS
                      </Badge>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-rose-600">
                        <XCircle className="h-3.5 w-3.5" /> {row.error}
                      </span>
                    );
                  },
                },
                {
                  key: "remove",
                  header: "",
                  width: "80px",
                  align: "right",
                  render: (f) => (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        setFixtures((prev) =>
                          prev.filter((item) => item.id !== f.id),
                        )
                      }
                    >
                      Remove
                    </Button>
                  ),
                },
              ]}
            />

            {canPublish && selectedCycleId && (
              <div className="flex flex-wrap items-end gap-3 border-t border-border pt-3">
                <div className="min-w-64 flex-1 space-y-1">
                  <Label htmlFor="parser-publish-notes">Release Notes</Label>
                  <Input
                    id="parser-publish-notes"
                    placeholder="e.g., Fallback XPath for SSC Tier-1 layout v2"
                    value={publishNotes}
                    onChange={(e) => setPublishNotes(e.target.value)}
                  />
                </div>
                <Button
                  disabled={
                    !regressionResult?.allPassed ||
                    fixtures.length < 5 ||
                    publishMutation.isPending
                  }
                  onClick={() => publishMutation.mutate()}
                >
                  {publishMutation.isPending
                    ? "Publishing..."
                    : "Publish Parser Profile"}
                </Button>
              </div>
            )}
          </Card>
        </TabsContent>

        <TabsContent value="versions">
          <VirtualTable
            rows={versionsData?.versions ?? []}
            getRowKey={(v) => v.id}
            ariaLabel="Parser profile versions"
            heightClassName="h-72"
            emptyMessage="No parser versions published for this cycle yet."
            columns={[
              {
                key: "version",
                header: "Version",
                width: "90px",
                render: (v) => (
                  <span className="font-mono font-semibold">
                    v{v.version}
                    {selectedCycle?.activeParserProfileId === v.id && (
                      <Badge variant="safe" className="ml-2">
                        Active
                      </Badge>
                    )}
                  </span>
                ),
              },
              {
                key: "fixtures",
                header: "Fixtures",
                width: "90px",
                render: (v) => `${v.fixturePassCount}/${v.fixtureTotalCount}`,
              },
              {
                key: "checksum",
                header: "Checksum",
                width: "120px",
                render: (v) => (
                  <span className="font-mono text-[11px]">
                    {v.checksum.slice(0, 10)}…
                  </span>
                ),
              },
              {
                key: "notes",
                header: "Notes",
                width: "1fr",
                render: (v) => v.notes ?? "—",
              },
              {
                key: "createdAt",
                header: "Created",
                width: "140px",
                render: (v) =>
                  format(new Date(v.createdAt), "dd MMM yyyy, HH:mm"),
              },
              {
                key: "rollback",
                header: "",
                width: "110px",
                align: "right",
                render: (v) =>
                  canPublish &&
                  selectedCycle?.activeParserProfileId !== v.id ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setRollbackTarget(v)}
                    >
                      <RotateCcw className="h-3 w-3" />
                      Rollback
                    </Button>
                  ) : null,
              },
            ]}
          />
        </TabsContent>

        <TabsContent value="captures">
          <VirtualTable
            rows={capturesData?.captures ?? []}
            getRowKey={(c) => c.id}
            ariaLabel="Failed HTML captures"
            heightClassName="h-80"
            emptyMessage="No failed HTML captures recorded."
            columns={[
              {
                key: "roll",
                header: "Roll No.",
                width: "120px",
                render: (c) => (
                  <span className="font-mono">{c.rollNumber ?? "—"}</span>
                ),
              },
              {
                key: "status",
                header: "Status",
                width: "100px",
                render: (c) => <Badge variant="warning">{c.status}</Badge>,
              },
              {
                key: "key",
                header: "Storage Key",
                width: "1fr",
                render: (c) => (
                  <span className="font-mono text-[11px]">
                    {c.rawHtmlStorageKey ?? "—"}
                  </span>
                ),
              },
              {
                key: "created",
                header: "Captured",
                width: "140px",
                render: (c) =>
                  format(new Date(c.createdAt), "dd MMM yyyy, HH:mm"),
              },
              {
                key: "download",
                header: "",
                width: "120px",
                align: "right",
                render: (c) =>
                  c.rawHtmlStorageKey ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        try {
                          await adminApi.downloadFailedCaptureHtml(c.id);
                          toast.success(
                            "Downloaded unstripped capture (.html)",
                          );
                        } catch (err) {
                          toast.error(extractApiError(err).message);
                        }
                      }}
                    >
                      <Download className="h-3 w-3" />
                      Download
                    </Button>
                  ) : null,
              },
            ]}
          />
        </TabsContent>
      </Tabs>

      <Dialog
        open={Boolean(rollbackTarget)}
        onOpenChange={(open) => !open && setRollbackTarget(null)}
      >
        <DialogContent>
          <DialogTitle>Rollback Parser Profile</DialogTitle>
          <DialogDescription>
            Atomically point this exam cycle back to immutable parser version v
            {rollbackTarget?.version} and invalidate cached profiles.
          </DialogDescription>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setRollbackTarget(null)}>
              Cancel
            </Button>
            <Button
              disabled={rollbackMutation.isPending}
              onClick={() =>
                rollbackTarget &&
                rollbackMutation.mutate(rollbackTarget.version)
              }
            >
              Confirm Rollback
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function AdminParserPage() {
  return (
    <RequireAdminSection section="parser">
      <ParserSandboxContent />
    </RequireAdminSection>
  );
}
