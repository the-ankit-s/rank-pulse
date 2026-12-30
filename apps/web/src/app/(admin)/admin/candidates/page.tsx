"use client";

import {
  CANDIDATE_SORT_OPTIONS,
  type CandidateExplorerFilter,
  type CandidateExplorerRow,
  type CandidateSort,
} from "@repo/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format, formatDistanceToNow } from "date-fns";
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Eye,
  FileCode2,
  Globe,
  KeyRound,
  Link2,
  Loader2,
  MoreHorizontal,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Tag,
  Trash2,
  TrendingUp,
  UserCheck,
  Users,
} from "lucide-react";
import { parseAsString, parseAsStringLiteral, useQueryStates } from "nuqs";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import {
  RequireAdminSection,
  useAdminContext,
} from "@/components/admin/admin-shell";
import {
  DeleteCandidateDialog,
  type EditableCandidateTarget,
  EditProfileDialog,
  ReasonActionDialog,
} from "@/components/admin/candidates/candidate-dialogs";
import {
  CandidateExplorerToolbar,
  type CandidateFilterState,
} from "@/components/admin/candidates/candidate-explorer-toolbar";
import { CandidateInspectionDrawer } from "@/components/admin/candidates/candidate-inspection-drawer";
import {
  formatGenderLabel,
  formatHorizontalLabel,
  formatRegionLabel,
  formatScoreShort,
  formatShiftParts,
  formatSourceLabel,
} from "@/components/admin/candidates/candidate-labels";
import { ChangeRequestsPanel } from "@/components/admin/candidates/change-requests-panel";
import { VirtualTable } from "@/components/admin/virtual-table";

function format2dp(val: string | null | undefined): string {
  if (val === null || val === undefined || val === "") return "—";
  const num = Number(val);
  if (!Number.isFinite(num)) return formatScoreShort(val);
  return num.toFixed(2);
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return (parts[0] ?? "?").slice(0, 2).toUpperCase();
  return `${parts[0]?.[0] ?? ""}${parts[parts.length - 1]?.[0] ?? ""}`.toUpperCase();
}

import { ActionTooltip } from "@/components/ui/action-tooltip";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { QueryErrorState } from "@/components/ui/query-error-state";
import {
  canManageCandidates,
  canModerateCandidates,
  isSuperAdmin,
} from "@/lib/admin/rbac";
import { adminApi } from "@/lib/admin-api";
import { extractApiError } from "@/lib/http";

function copyRoll(roll: string) {
  if (!navigator.clipboard) return;
  void navigator.clipboard.writeText(roll).then(
    () => toast.success(`Copied ${roll}`),
    () => toast.error("Failed to copy"),
  );
}

function CandidatesContent() {
  const { user, selectedCycleId, selectedCycle, refetchOverview } =
    useAdminContext();
  const queryClient = useQueryClient();

  const canEdit = canManageCandidates(user.role);
  const canModerate = canModerateCandidates(user.role);
  const canUnclaim = isSuperAdmin(user.role);
  const canExport = isSuperAdmin(user.role);

  const [params, setParams] = useQueryStates({
    q: parseAsString.withDefault(""),
    roll: parseAsString.withDefault(""),
    shiftKey: parseAsString.withDefault(""),
    verticalCategory: parseAsString.withDefault(""),
    horizontalCategory: parseAsString.withDefault(""),
    gender: parseAsString.withDefault(""),
    regionCode: parseAsString.withDefault(""),
    paperLanguage: parseAsString.withDefault(""),
    status: parseAsString.withDefault(""),
    claimStatus: parseAsString.withDefault(""),
    sourceType: parseAsString.withDefault(""),
    minRawScore: parseAsString.withDefault(""),
    maxRawScore: parseAsString.withDefault(""),
    hasFinalDiff: parseAsString.withDefault(""),
    sort: parseAsStringLiteral(CANDIDATE_SORT_OPTIONS).withDefault("newest"),
  });

  const effectiveQ = params.q || params.roll;
  const [searchInput, setSearchInput] = useState(effectiveQ);
  const [filtersOpen, setFiltersOpen] = useState(false);

  // Keyset pagination state: stack of cursors for Prev/Next, plus optional Load More append list.
  const [cursorStack, setCursorStack] = useState<Array<string | undefined>>([
    undefined,
  ]);
  const [appendMode, setAppendMode] = useState(false);
  const [appendedItems, setAppendedItems] = useState<CandidateExplorerRow[]>(
    [],
  );

  // Selection state: explicitly distinguishes current-page IDs vs entire filtered set.
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [selectAllFiltered, setSelectAllFiltered] = useState(false);

  // Inspection drawer & dialogs
  const [inspectId, setInspectId] = useState<string | null>(null);
  const [editTarget, setEditTarget] = useState<EditableCandidateTarget | null>(
    null,
  );
  const [passcodeTarget, setPasscodeTarget] = useState<{
    id: string;
    rollNumber: string;
    candidateName: string;
  } | null>(null);
  const [unclaimTarget, setUnclaimTarget] = useState<{
    id: string;
    rollNumber: string;
    candidateName: string;
    ownerEmail: string;
  } | null>(null);
  const [quarantineTarget, setQuarantineTarget] = useState<{
    id: string;
    rollNumber: string;
    candidateName: string;
    isQuarantined: boolean;
  } | null>(null);
  const [bulkDialog, setBulkDialog] = useState<{
    action: "QUARANTINE" | "RESTORE" | "RESCORE";
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{
    id: string;
    rollNumber: string;
    candidateName: string;
  } | null>(null);
  const [exporting, setExporting] = useState(false);
  const [activeView, setActiveView] = useState<"submissions" | "requests">(
    "submissions",
  );

  const changeReqCountQuery = useQuery({
    queryKey: ["admin", "change-requests", selectedCycleId, "PENDING"],
    queryFn: () =>
      adminApi.listProfileChangeRequests(selectedCycleId, "PENDING"),
    enabled: Boolean(selectedCycleId),
  });
  const pendingChangeCount = changeReqCountQuery.data?.counts.pending ?? 0;

  // Debounce search input into URL query param.
  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchInput !== effectiveQ) {
        void setParams({ q: searchInput, roll: "" });
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput, effectiveQ, setParams]);

  const filterKey = JSON.stringify({
    selectedCycleId,
    q: effectiveQ,
    shiftKey: params.shiftKey,
    verticalCategory: params.verticalCategory,
    horizontalCategory: params.horizontalCategory,
    gender: params.gender,
    regionCode: params.regionCode,
    paperLanguage: params.paperLanguage,
    status: params.status,
    claimStatus: params.claimStatus,
    sourceType: params.sourceType,
    minRawScore: params.minRawScore,
    maxRawScore: params.maxRawScore,
    hasFinalDiff: params.hasFinalDiff,
    sort: params.sort,
  });

  const prevFilterKeyRef = useRef(filterKey);
  useEffect(() => {
    if (prevFilterKeyRef.current !== filterKey) {
      prevFilterKeyRef.current = filterKey;
      setCursorStack([undefined]);
      setAppendMode(false);
      setAppendedItems([]);
      setSelectedIds(new Set());
      setSelectAllFiltered(false);
    }
  }, [filterKey]);

  const apiFilter = useMemo<CandidateExplorerFilter>(() => {
    const f: CandidateExplorerFilter = { examCycleId: selectedCycleId };
    if (effectiveQ.trim()) f.q = effectiveQ.trim();
    if (params.shiftKey) f.shiftKey = params.shiftKey;
    if (params.verticalCategory)
      f.verticalCategory =
        params.verticalCategory as CandidateExplorerFilter["verticalCategory"];
    if (params.horizontalCategory)
      f.horizontalCategory =
        params.horizontalCategory as CandidateExplorerFilter["horizontalCategory"];
    if (params.gender)
      f.gender = params.gender as CandidateExplorerFilter["gender"];
    if (params.regionCode) f.regionCode = params.regionCode;
    if (params.paperLanguage)
      f.paperLanguage =
        params.paperLanguage as CandidateExplorerFilter["paperLanguage"];
    if (
      params.status === "ACTIVE" ||
      params.status === "PARTIAL" ||
      params.status === "QUARANTINED"
    )
      f.status = params.status;
    if (params.claimStatus === "CLAIMED" || params.claimStatus === "UNCLAIMED")
      f.claimStatus = params.claimStatus;
    if (params.sourceType === "URL" || params.sourceType === "HTML_UPLOAD")
      f.sourceType = params.sourceType;
    if (/^-?\d+(\.\d{1,5})?$/.test(params.minRawScore.trim()))
      f.minRawScore = params.minRawScore.trim();
    if (/^-?\d+(\.\d{1,5})?$/.test(params.maxRawScore.trim()))
      f.maxRawScore = params.maxRawScore.trim();
    if (params.hasFinalDiff === "true") f.hasFinalDiff = true;
    else if (params.hasFinalDiff === "false") f.hasFinalDiff = false;
    return f;
  }, [selectedCycleId, effectiveQ, params]);

  const activeCursor = cursorStack[cursorStack.length - 1];

  const explorerQuery = useQuery({
    queryKey: [
      "admin",
      "candidates",
      "explorer",
      apiFilter,
      params.sort,
      activeCursor,
    ],
    queryFn: () =>
      adminApi.exploreCandidates({
        ...apiFilter,
        sort: params.sort as CandidateSort,
        ...(activeCursor ? { cursor: activeCursor } : {}),
        limit: 50,
      }),
    enabled: Boolean(selectedCycleId),
  });

  const rows = useMemo(() => {
    const currentPage = explorerQuery.data?.items ?? [];
    if (!appendMode || cursorStack.length <= 1) return currentPage;
    const seen = new Set(appendedItems.map((r) => r.id));
    return [...appendedItems, ...currentPage.filter((r) => !seen.has(r.id))];
  }, [
    appendMode,
    appendedItems,
    cursorStack.length,
    explorerQuery.data?.items,
  ]);

  const summary = explorerQuery.data?.summary ?? {
    totalMatched: 0,
    activeCount: 0,
    partialCount: 0,
    quarantinedCount: 0,
    urlCount: 0,
    htmlCount: 0,
    avgRawScore: null,
  };
  const nextCursor = explorerQuery.data?.nextCursor ?? null;
  const shifts = explorerQuery.data?.shifts ?? [];

  const invalidateExplorer = () => {
    refetchOverview();
    void queryClient.invalidateQueries({
      queryKey: ["admin", "candidates"],
    });
  };

  const editMutation = useMutation({
    mutationFn: (
      payload: Parameters<typeof adminApi.updateCandidateProfile>[1] & {
        id: string;
      },
    ) => {
      const { id, ...body } = payload;
      return adminApi.updateCandidateProfile(id, body);
    },
    onSuccess: () => {
      toast.success("Candidate profile updated & audited");
      setEditTarget(null);
      invalidateExplorer();
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const passcodeMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      adminApi.resetCandidatePasscode(id, reason),
    onSuccess: () => {
      toast.success("Candidate login passcode cleared & audited");
      setPasscodeTarget(null);
      invalidateExplorer();
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const unclaimMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      adminApi.unclaimCandidate(id, reason),
    onSuccess: () => {
      toast.success("Scorecard unclaimed & audited");
      setUnclaimTarget(null);
      invalidateExplorer();
      void queryClient.invalidateQueries({
        queryKey: ["admin", "candidates", "inspect"],
      });
      void queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const quarantineMutation = useMutation({
    mutationFn: ({
      id,
      action,
      reason,
    }: {
      id: string;
      action: "QUARANTINE" | "RESTORE";
      reason: string;
    }) => adminApi.toggleCandidateQuarantine(id, { action, reason }),
    onSuccess: (_res, vars) => {
      toast.success(
        vars.action === "QUARANTINE"
          ? "Submission moved to quarantine"
          : "Submission restored to active rankings",
      );
      setQuarantineTarget(null);
      invalidateExplorer();
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const rescoreMutation = useMutation({
    mutationFn: (id: string) => adminApi.rescoreCandidate(id),
    onSuccess: (res) => {
      toast.success(
        `Re-scored (${res.mode === "REPARSE_HTML" ? "re-parsed HTML" : "stored answers"}): v${res.snapshotVersion} · score ${formatScoreShort(res.rawScore)}`,
      );
      invalidateExplorer();
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => adminApi.deleteCandidate(id),
    onSuccess: () => {
      toast.success("Candidate record deleted & audited");
      setDeleteTarget(null);
      setInspectId(null);
      invalidateExplorer();
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const bulkMutation = useMutation({
    mutationFn: (payload: {
      action: "QUARANTINE" | "RESTORE" | "RESCORE";
      reason: string;
    }) => {
      if (selectAllFiltered) {
        return adminApi.bulkCandidateAction({
          scope: "filter",
          action: payload.action,
          filter: apiFilter,
          expectedCount: summary.totalMatched,
          reason: payload.reason,
        });
      }
      return adminApi.bulkCandidateAction({
        scope: "ids",
        action: payload.action,
        ids: [...selectedIds],
        reason: payload.reason,
      });
    },
    onSuccess: (res) => {
      const verb =
        res.action === "RESCORE"
          ? "re-scored"
          : res.action === "QUARANTINE"
            ? "quarantined"
            : "restored";
      if (res.failed.length === 0) {
        toast.success(`${res.succeeded.length} submissions ${verb}`);
      } else {
        toast.warning(
          `${res.succeeded.length} ${verb}, ${res.failed.length} failed`,
        );
      }
      if ((res.skippedPartialCount ?? 0) > 0) {
        toast.info(
          `Skipped ${res.skippedPartialCount} partial in-flight row(s)`,
        );
      }
      setBulkDialog(null);
      setSelectedIds(new Set());
      setSelectAllFiltered(false);
      invalidateExplorer();
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const visibleIds = rows.map((r) => r.id);
  const allVisibleSelected =
    visibleIds.length > 0 && visibleIds.every((id) => selectedIds.has(id));

  const toggleSelect = (id: string) => {
    setSelectAllFiltered(false);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllVisible = () => {
    setSelectAllFiltered(false);
    if (allVisibleSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(visibleIds));
    }
  };

  const inspectIndex = inspectId
    ? rows.findIndex((r) => r.id === inspectId)
    : -1;

  const filterState: CandidateFilterState = {
    q: effectiveQ,
    shiftKey: params.shiftKey,
    verticalCategory: params.verticalCategory,
    horizontalCategory: params.horizontalCategory,
    gender: params.gender,
    regionCode: params.regionCode,
    paperLanguage: params.paperLanguage,
    status: params.status,
    claimStatus: params.claimStatus,
    sourceType: params.sourceType,
    minRawScore: params.minRawScore,
    maxRawScore: params.maxRawScore,
    hasFinalDiff: params.hasFinalDiff,
    sort: params.sort as CandidateSort,
  };

  return (
    <div className="space-y-4 pb-16">
      <AdminPageHeader
        title="Submissions & Candidate Explorer"
        description="Browse, filter, inspect, and manage every submission in the active exam cycle with full unstripped metadata and transactional audit logs."
        badge={
          <Badge variant="neutral" className="text-[10px] uppercase">
            {selectedCycle?.status ?? "ACTIVE"} Cycle
          </Badge>
        }
      />

      <div className="inline-flex rounded-lg border border-border bg-surface-muted/50 p-0.5 text-xs font-semibold">
        <button
          type="button"
          onClick={() => setActiveView("submissions")}
          className={`rounded-md px-3 py-1.5 transition-colors ${
            activeView === "submissions"
              ? "bg-surface text-foreground shadow-2xs"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Submissions ({summary.totalMatched.toLocaleString()})
        </button>
        <button
          type="button"
          onClick={() => setActiveView("requests")}
          className={`rounded-md px-3 py-1.5 transition-colors ${
            activeView === "requests"
              ? "bg-surface text-foreground shadow-2xs"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Change Requests{" "}
          {pendingChangeCount > 0 ? (
            <span className="ml-1 rounded-full bg-warning px-1.5 py-0.5 text-[10px] font-bold text-on-solid tabular-nums">
              {pendingChangeCount}
            </span>
          ) : (
            "(0)"
          )}
        </button>
      </div>

      {changeReqCountQuery.isError && (
        <QueryErrorState
          variant="inline"
          error={changeReqCountQuery.error}
          isRetrying={changeReqCountQuery.isFetching}
          onRetry={() => void changeReqCountQuery.refetch()}
        />
      )}

      {activeView === "requests" ? (
        <ChangeRequestsPanel
          examCycleId={selectedCycleId}
          onInspectCandidate={(id) => setInspectId(id)}
          onChanged={() => {
            invalidateExplorer();
            void queryClient.invalidateQueries({
              queryKey: ["admin", "change-requests"],
            });
          }}
        />
      ) : (
        <>
          {/* 4-Card Interactive Summary Strip */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <button
              type="button"
              onClick={() => void setParams({ status: "", sourceType: "" })}
              className={`rounded-xl border bg-surface p-3.5 text-left shadow-2xs transition hover:border-accent-border ${
                !params.status && !params.sourceType
                  ? "border-accent-border ring-1 ring-accent/20"
                  : "border-border"
              }`}
            >
              <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
                <span>All Matched</span>
                <Users className="h-3.5 w-3.5 text-accent" />
              </div>
              <p className="mt-1 text-2xl font-bold tabular-nums">
                {summary.totalMatched.toLocaleString()}
              </p>
              <p className="mt-0.5 text-[10px] text-muted-foreground">
                Click to clear status/source filters
              </p>
            </button>

            <button
              type="button"
              onClick={() =>
                void setParams({
                  status:
                    params.status === "ACTIVE"
                      ? "QUARANTINED"
                      : params.status === "QUARANTINED"
                        ? ""
                        : "ACTIVE",
                })
              }
              className={`rounded-xl border bg-surface p-3.5 text-left shadow-2xs transition hover:border-success-border ${
                params.status
                  ? "border-success-border ring-1 ring-success/20"
                  : "border-border"
              }`}
            >
              <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
                <span>Active vs. Quarantined</span>
                <ShieldCheck className="h-3.5 w-3.5 text-success" />
              </div>
              <div className="mt-1 flex items-baseline gap-2 tabular-nums">
                <span className="text-2xl font-bold text-success">
                  {summary.activeCount.toLocaleString()}
                </span>
                <span className="text-sm font-semibold text-warning">
                  / {summary.quarantinedCount.toLocaleString()} Q
                </span>
              </div>
              <p className="mt-0.5 text-[10px] text-muted-foreground tabular-nums">
                {params.status
                  ? `Filtered: ${params.status}`
                  : summary.partialCount > 0
                    ? `+ ${summary.partialCount.toLocaleString()} partial in-flight`
                    : "Click to filter Active / Quarantined"}
              </p>
            </button>

            <button
              type="button"
              onClick={() =>
                void setParams({
                  sourceType:
                    params.sourceType === "URL"
                      ? "HTML_UPLOAD"
                      : params.sourceType === "HTML_UPLOAD"
                        ? ""
                        : "URL",
                })
              }
              className={`rounded-xl border bg-surface p-3.5 text-left shadow-2xs transition hover:border-info-border ${
                params.sourceType
                  ? "border-info-border ring-1 ring-info/20"
                  : "border-border"
              }`}
            >
              <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
                <span>URL vs. HTML Upload</span>
                <Globe className="h-3.5 w-3.5 text-info" />
              </div>
              <div className="mt-1 flex items-baseline gap-2 tabular-nums">
                <span className="text-2xl font-bold">
                  {summary.urlCount.toLocaleString()}
                </span>
                <span className="text-sm font-medium text-muted-foreground">
                  URL · {summary.htmlCount.toLocaleString()} HTML
                </span>
              </div>
              <p className="mt-0.5 text-[10px] text-muted-foreground">
                {params.sourceType
                  ? `Filtered: ${formatSourceLabel(params.sourceType as "URL" | "HTML_UPLOAD")}`
                  : "Click to toggle URL / HTML"}
              </p>
            </button>

            {(() => {
              const avgCard = (
                <Card className="h-full p-3.5 shadow-2xs">
                  <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
                    <span>Average Raw Score</span>
                    <TrendingUp className="h-3.5 w-3.5 text-warning" />
                  </div>
                  <p className="mt-1 text-2xl font-bold tabular-nums">
                    {format2dp(summary.avgRawScore)}
                  </p>
                  <p className="mt-0.5 text-[10px] text-muted-foreground tabular-nums">
                    Max {format2dp(selectedCycle?.markingScheme.maxMarks)} marks
                  </p>
                </Card>
              );
              return summary.avgRawScore ? (
                <ActionTooltip
                  content={`Exact: ${formatScoreShort(summary.avgRawScore)}`}
                >
                  <div className="h-full">{avgCard}</div>
                </ActionTooltip>
              ) : (
                avgCard
              );
            })()}
          </div>

          {/* Toolbar */}
          <CandidateExplorerToolbar
            searchInput={searchInput}
            onSearchInputChange={setSearchInput}
            filters={filterState}
            onFilterChange={(patch) => void setParams(patch)}
            onClearAll={() => {
              setSearchInput("");
              void setParams({
                q: "",
                roll: "",
                shiftKey: "",
                verticalCategory: "",
                horizontalCategory: "",
                gender: "",
                regionCode: "",
                paperLanguage: "",
                status: "",
                claimStatus: "",
                sourceType: "",
                minRawScore: "",
                maxRawScore: "",
                hasFinalDiff: "",
                sort: "newest",
              });
            }}
            shifts={shifts}
            regionType={selectedCycle?.regionType ?? "STATES_36"}
            filtersOpen={filtersOpen}
            onToggleFilters={() => setFiltersOpen((v) => !v)}
            canExport={canExport}
            exporting={exporting}
            onExportCsv={async () => {
              setExporting(true);
              try {
                await adminApi.exportCandidatesCsv({
                  ...apiFilter,
                  sort: params.sort,
                });
                toast.success("CSV export started & audited");
              } catch (err) {
                toast.error(extractApiError(err).message);
              } finally {
                setExporting(false);
              }
            }}
            totalMatched={summary.totalMatched}
            allVisibleSelected={allVisibleSelected}
            visibleCount={rows.length}
            onToggleSelectAllVisible={toggleSelectAllVisible}
          />

          {/* Master Virtualized Table */}
          {explorerQuery.isError && (
            <QueryErrorState
              variant="inline"
              error={explorerQuery.error}
              isRetrying={explorerQuery.isFetching}
              onRetry={() => void explorerQuery.refetch()}
            />
          )}

          {explorerQuery.isLoading && rows.length === 0 ? (
            <Card className="space-y-2 p-4">
              {["sk-1", "sk-2", "sk-3", "sk-4", "sk-5", "sk-6"].map((key) => (
                <div
                  key={key}
                  className="flex h-12 animate-pulse items-center gap-4 rounded-lg bg-surface-muted/60 px-3"
                >
                  <div className="h-7 w-7 rounded-full bg-surface-muted" />
                  <div className="h-3 w-36 rounded bg-surface-muted" />
                  <div className="h-3 w-24 rounded bg-surface-muted" />
                  <div className="ml-auto h-3 w-20 rounded bg-surface-muted" />
                </div>
              ))}
            </Card>
          ) : (
            <VirtualTable
              rows={rows}
              getRowKey={(r) => r.id}
              ariaLabel="Submissions and candidate explorer"
              estimateSize={62}
              heightClassName="h-[calc(100vh-22rem)] min-h-[28rem]"
              emptyMessage="No submissions match your current filters."
              onRowClick={(r) => setInspectId(r.id)}
              rowClassName={(r) =>
                selectedIds.has(r.id) || selectAllFiltered
                  ? "bg-accent-soft"
                  : undefined
              }
              columns={[
                {
                  key: "select",
                  header: "",
                  width: "28px",
                  render: (r) => (
                    <input
                      type="checkbox"
                      checked={selectAllFiltered || selectedIds.has(r.id)}
                      onChange={() => toggleSelect(r.id)}
                      aria-label={`Select ${r.rollNumber}`}
                      className="h-3.5 w-3.5 rounded border-border accent-accent"
                    />
                  ),
                },
                {
                  key: "candidate",
                  header: "Candidate",
                  width: "minmax(180px, 1.35fr)",
                  render: (r) => (
                    <div className="flex min-w-0 items-center gap-2.5 py-0.5">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent-soft text-[10px] font-bold text-accent-text">
                        {getInitials(r.candidateName)}
                      </span>
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-1">
                          <span className="font-mono text-xs font-bold text-foreground">
                            {r.rollNumber}
                          </span>
                          <ActionTooltip content={`Copy roll ${r.rollNumber}`}>
                            <button
                              type="button"
                              onClick={() => copyRoll(r.rollNumber)}
                              aria-label={`Copy roll ${r.rollNumber}`}
                              className="text-muted-foreground opacity-60 transition hover:text-foreground hover:opacity-100"
                            >
                              <Copy className="h-3 w-3" />
                            </button>
                          </ActionTooltip>
                          {r.hasPasscode && (
                            <ActionTooltip content="Optional login passcode set">
                              <span className="inline-flex">
                                <KeyRound className="h-3 w-3 shrink-0 text-warning" />
                              </span>
                            </ActionTooltip>
                          )}
                          {r.ownerEmail && (
                            <ActionTooltip
                              content={`Claimed by ${r.ownerName ?? ""} (${r.ownerEmail})`}
                            >
                              <span className="inline-flex items-center gap-0.5 rounded bg-accent-soft px-1 py-0.5 text-[9px] font-semibold text-accent-text">
                                <UserCheck className="h-2.5 w-2.5 shrink-0" />
                                Claimed
                              </span>
                            </ActionTooltip>
                          )}
                        </div>
                        <p className="truncate text-[11px] font-medium text-muted-foreground">
                          {r.candidateName}
                          {r.ownerEmail ? ` · ${r.ownerEmail}` : ""}
                        </p>
                      </div>
                    </div>
                  ),
                },
                {
                  key: "shift",
                  header: "Shift",
                  width: "120px",
                  render: (r) => {
                    const parts = formatShiftParts(r.shiftKey);
                    return (
                      <div className="inline-flex max-w-full flex-col rounded-md bg-surface-muted/70 px-2 py-1 leading-tight">
                        <span className="truncate text-[11px] font-semibold">
                          {parts.date}
                        </span>
                        {parts.time && (
                          <span className="truncate text-[10px] text-muted-foreground">
                            {parts.time}
                          </span>
                        )}
                      </div>
                    );
                  },
                },
                {
                  key: "scores",
                  header: "Score & Accuracy",
                  width: "148px",
                  render: (r) => (
                    <ActionTooltip
                      content={`Raw: ${formatScoreShort(r.rawScore)}${r.normalizedScore ? ` · Norm: ${formatScoreShort(r.normalizedScore)}` : ""}${r.accuracyPct ? ` · Acc: ${formatScoreShort(r.accuracyPct)}%` : ""}`}
                    >
                      <div className="space-y-1 tabular-nums">
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="font-mono text-xs font-bold text-foreground">
                            {format2dp(r.rawScore)}
                          </span>
                          {r.normalizedScore && (
                            <span className="font-mono text-[10px] text-accent-text">
                              → {format2dp(r.normalizedScore)}
                            </span>
                          )}
                          {r.finalDiff && r.finalDiff !== "0.00000" && (
                            <Badge
                              variant={
                                r.finalDiff.startsWith("-") ? "reach" : "safe"
                              }
                              className="px-1.5 py-0 font-mono text-[9px]"
                            >
                              {r.finalDiff.startsWith("-") ? "" : "+"}
                              {format2dp(r.finalDiff)}
                            </Badge>
                          )}
                        </div>
                        <div className="flex items-center gap-1 text-[10px]">
                          <span className="rounded bg-success-soft px-1 font-mono font-semibold text-success-foreground">
                            {r.rightCount ?? 0}R
                          </span>
                          <span className="rounded bg-danger-soft px-1 font-mono font-semibold text-danger-foreground">
                            {r.wrongCount ?? 0}W
                          </span>
                          <span className="text-muted-foreground">
                            {r.accuracyPct
                              ? `${format2dp(r.accuracyPct)}%`
                              : "—"}
                          </span>
                        </div>
                      </div>
                    </ActionTooltip>
                  ),
                },
                {
                  key: "profile",
                  header: "Profile",
                  width: "minmax(112px, 0.9fr)",
                  render: (r) => {
                    const pills = [
                      r.verticalCategory,
                      formatHorizontalLabel(r.horizontalCategory),
                      formatGenderLabel(r.gender),
                      r.regionCode ? formatRegionLabel(r.regionCode) : null,
                    ].filter((p): p is string => Boolean(p));
                    return (
                      <div className="flex flex-wrap gap-1 overflow-hidden">
                        {pills.slice(0, 3).map((pill) => (
                          <span
                            key={pill}
                            className="rounded-md bg-surface-muted px-1.5 py-0.5 text-[10px] font-medium text-foreground/85"
                          >
                            {pill}
                          </span>
                        ))}
                      </div>
                    );
                  },
                },
                {
                  key: "meta",
                  header: "Source",
                  width: "96px",
                  render: (r) => (
                    <ActionTooltip
                      content={`Strategy: ${r.matchedStrategyType}`}
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-1 text-[11px] font-medium">
                          {r.sourceType === "URL" ? (
                            <Link2 className="h-3 w-3 shrink-0 text-info" />
                          ) : (
                            <FileCode2 className="h-3 w-3 shrink-0 text-accent" />
                          )}
                          <span className="truncate">
                            {r.sourceType === "URL" ? "URL" : "HTML"}
                          </span>
                        </div>
                        <span className="inline-block rounded bg-surface-muted px-1 font-mono text-[10px] text-muted-foreground">
                          {r.parserVersion ? `v${r.parserVersion}` : "—"}
                        </span>
                      </div>
                    </ActionTooltip>
                  ),
                },
                {
                  key: "status",
                  header: "Status",
                  width: "116px",
                  render: (r) =>
                    r.isPartial ? (
                      <ActionTooltip content="In-flight partial scorecard: excluded from official ranks, histograms, and average raw score until all sections finish.">
                        <Badge
                          variant="warning"
                          className="gap-1 px-2 text-[10px] tabular-nums"
                        >
                          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-warning" />
                          Partial{" "}
                          {r.partialProgress
                            ? `${r.partialProgress.loadedParts}/${r.partialProgress.totalParts}`
                            : "…"}
                        </Badge>
                      </ActionTooltip>
                    ) : (
                      <Badge
                        variant={r.isQuarantined ? "warning" : "safe"}
                        className="gap-1 px-2 text-[10px]"
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            r.isQuarantined ? "bg-warning" : "bg-success"
                          }`}
                        />
                        {r.isQuarantined ? "Quar." : "Active"}
                      </Badge>
                    ),
                },
                {
                  key: "submitted",
                  header: "Submitted",
                  width: "90px",
                  render: (r) => (
                    <ActionTooltip
                      content={format(
                        new Date(r.createdAt),
                        "dd MMM yyyy, HH:mm:ss",
                      )}
                    >
                      <div className="min-w-0 tabular-nums">
                        <p className="truncate text-[11px] font-medium">
                          {formatDistanceToNow(new Date(r.createdAt), {
                            addSuffix: true,
                          }).replace("less than a minute ago", "just now")}
                        </p>
                        <p className="text-[10px] text-muted-foreground">
                          {format(new Date(r.createdAt), "dd MMM")}
                        </p>
                      </div>
                    </ActionTooltip>
                  ),
                },
                {
                  key: "actions",
                  header: "Actions",
                  width: "106px",
                  align: "right",
                  render: (r) => (
                    <div className="flex justify-end gap-0.5">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 px-2 text-[11px]"
                        onClick={() => setInspectId(r.id)}
                      >
                        <Eye className="h-3 w-3" />
                        Inspect
                      </Button>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 w-7 p-0"
                            aria-label={`More actions for ${r.rollNumber}`}
                          >
                            <MoreHorizontal className="h-3.5 w-3.5" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => setInspectId(r.id)}>
                            <Eye className="h-3.5 w-3.5" /> Inspect 360°
                          </DropdownMenuItem>
                          {canEdit && (
                            <DropdownMenuItem onClick={() => setEditTarget(r)}>
                              <Tag className="h-3.5 w-3.5" /> Edit Profile /
                              Tags
                            </DropdownMenuItem>
                          )}
                          {canEdit && r.hasPasscode && (
                            <DropdownMenuItem
                              onClick={() =>
                                setPasscodeTarget({
                                  id: r.id,
                                  rollNumber: r.rollNumber,
                                  candidateName: r.candidateName,
                                })
                              }
                            >
                              <KeyRound className="h-3.5 w-3.5" /> Reset
                              Passcode
                            </DropdownMenuItem>
                          )}
                          {canModerate && (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                onClick={() =>
                                  setQuarantineTarget({
                                    id: r.id,
                                    rollNumber: r.rollNumber,
                                    candidateName: r.candidateName,
                                    isQuarantined: r.isQuarantined,
                                  })
                                }
                              >
                                {r.isQuarantined ? (
                                  <>
                                    <ShieldCheck className="h-3.5 w-3.5 text-success" />
                                    Restore Active
                                  </>
                                ) : (
                                  <>
                                    <ShieldAlert className="h-3.5 w-3.5 text-warning" />
                                    Quarantine
                                  </>
                                )}
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onClick={() => rescoreMutation.mutate(r.id)}
                              >
                                <RefreshCw className="h-3.5 w-3.5" /> Re-Score
                              </DropdownMenuItem>
                            </>
                          )}
                          {canEdit && (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                className="text-danger"
                                onClick={() =>
                                  setDeleteTarget({
                                    id: r.id,
                                    rollNumber: r.rollNumber,
                                    candidateName: r.candidateName,
                                  })
                                }
                              >
                                <Trash2 className="h-3.5 w-3.5" /> Delete
                              </DropdownMenuItem>
                            </>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  ),
                },
              ]}
            />
          )}

          {/* Keyset Pagination Footer */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span className="tabular-nums">
              Page {cursorStack.length} · Showing {rows.length} of{" "}
              {summary.totalMatched.toLocaleString()} matching
            </span>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={cursorStack.length <= 1 || explorerQuery.isFetching}
                onClick={() => {
                  setAppendMode(false);
                  setAppendedItems([]);
                  setCursorStack((prev) => prev.slice(0, -1));
                }}
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Previous
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={!nextCursor || explorerQuery.isFetching}
                onClick={() => {
                  if (!nextCursor) return;
                  setAppendMode(false);
                  setAppendedItems([]);
                  setCursorStack((prev) => [...prev, nextCursor]);
                }}
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </Button>
              {nextCursor && (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={explorerQuery.isFetching}
                  onClick={() => {
                    setAppendedItems(rows);
                    setAppendMode(true);
                    setCursorStack((prev) => [...prev, nextCursor]);
                  }}
                >
                  Load More
                </Button>
              )}
            </div>
          </div>

          {/* Explicit Bulk Action Bar (Page vs Filtered Set) */}
          {(selectedIds.size > 0 || selectAllFiltered) && canModerate && (
            <div className="fixed right-6 bottom-5 z-40 flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-surface px-4 py-2.5 shadow-xl">
              <div className="flex items-center gap-2 text-xs">
                <span className="font-semibold tabular-nums">
                  {selectAllFiltered
                    ? `All ${summary.totalMatched} matching filter`
                    : `${selectedIds.size} selected on page`}
                </span>
                {!selectAllFiltered &&
                  summary.totalMatched > selectedIds.size &&
                  summary.totalMatched <= 500 && (
                    <button
                      type="button"
                      className="text-[11px] font-medium text-accent hover:underline"
                      onClick={() => setSelectAllFiltered(true)}
                    >
                      Select all {summary.totalMatched} matching filter
                    </button>
                  )}
              </div>
              <div className="h-4 w-px bg-border" />
              <Button
                size="sm"
                variant="outline"
                onClick={() => setBulkDialog({ action: "QUARANTINE" })}
              >
                <ShieldAlert className="h-3.5 w-3.5 text-warning" />
                Quarantine
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setBulkDialog({ action: "RESTORE" })}
              >
                <ShieldCheck className="h-3.5 w-3.5 text-success" />
                Restore
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setBulkDialog({ action: "RESCORE" })}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Re-Score
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setSelectedIds(new Set());
                  setSelectAllFiltered(false);
                }}
              >
                Clear
              </Button>
            </div>
          )}

          {/* 5-Tab 360° Candidate Inspection Drawer */}
          <CandidateInspectionDrawer
            candidateId={inspectId}
            open={Boolean(inspectId)}
            onOpenChange={(open) => !open && setInspectId(null)}
            hasPrev={inspectIndex > 0}
            hasNext={inspectIndex >= 0 && inspectIndex < rows.length - 1}
            onPrev={() => {
              if (inspectIndex > 0)
                setInspectId(rows[inspectIndex - 1]?.id ?? null);
            }}
            onNext={() => {
              if (inspectIndex >= 0 && inspectIndex < rows.length - 1) {
                setInspectId(rows[inspectIndex + 1]?.id ?? null);
              }
            }}
            positionLabel={
              inspectIndex >= 0 ? `${inspectIndex + 1} of ${rows.length}` : null
            }
            canEdit={canEdit}
            canModerate={canModerate}
            canUnclaim={canUnclaim}
            onEditProfile={(c) => setEditTarget(c)}
            onResetPasscode={(t) => setPasscodeTarget(t)}
            onUnclaim={(t) => setUnclaimTarget(t)}
            onToggleQuarantine={(t) => setQuarantineTarget(t)}
            onRescore={(id) => rescoreMutation.mutate(id)}
            rescoring={rescoreMutation.isPending}
            onDelete={(t) => setDeleteTarget(t)}
          />

          {/* Dialogs */}
          <EditProfileDialog
            target={editTarget}
            onClose={() => setEditTarget(null)}
            regionType={selectedCycle?.regionType ?? "STATES_36"}
            extraFieldsSchema={selectedCycle?.extraFieldsSchema ?? []}
            pending={editMutation.isPending}
            onSave={(payload) => editMutation.mutate(payload)}
          />

          <ReasonActionDialog
            open={Boolean(passcodeTarget)}
            title="Reset Candidate Login Passcode"
            description={`Clear the optional roll-number login passcode for ${passcodeTarget?.candidateName ?? ""} (${passcodeTarget?.rollNumber ?? ""}).`}
            confirmLabel="Clear Passcode"
            placeholder="Candidate verified identity and requested reset"
            pending={passcodeMutation.isPending}
            onClose={() => setPasscodeTarget(null)}
            onConfirm={(reason) =>
              passcodeTarget &&
              passcodeMutation.mutate({ id: passcodeTarget.id, reason })
            }
          />

          <ReasonActionDialog
            open={Boolean(unclaimTarget)}
            title="Unclaim Scorecard Ownership"
            description={`Unlink ${unclaimTarget?.candidateName ?? ""} (Roll ${unclaimTarget?.rollNumber ?? ""}) from ${unclaimTarget?.ownerEmail ?? "the owner account"}. All scorecard data stays intact.`}
            confirmLabel="Unclaim Scorecard"
            placeholder="e.g., Wrong roll claimed by user / QA cleanup"
            pending={unclaimMutation.isPending}
            onClose={() => setUnclaimTarget(null)}
            onConfirm={(reason) =>
              unclaimTarget &&
              unclaimMutation.mutate({ id: unclaimTarget.id, reason })
            }
          />

          <ReasonActionDialog
            open={Boolean(quarantineTarget)}
            title={
              quarantineTarget?.isQuarantined
                ? "Restore Submission to Active Rankings"
                : "Move Submission to Quarantine"
            }
            description={`${quarantineTarget?.candidateName ?? ""} · Roll ${quarantineTarget?.rollNumber ?? ""}`}
            confirmLabel={
              quarantineTarget?.isQuarantined
                ? "Restore Active"
                : "Move to Quarantine"
            }
            placeholder="Explain why this status is being changed..."
            pending={quarantineMutation.isPending}
            onClose={() => setQuarantineTarget(null)}
            onConfirm={(reason) =>
              quarantineTarget &&
              quarantineMutation.mutate({
                id: quarantineTarget.id,
                action: quarantineTarget.isQuarantined
                  ? "RESTORE"
                  : "QUARANTINE",
                reason,
              })
            }
          />

          <ReasonActionDialog
            open={Boolean(bulkDialog)}
            title={`Bulk ${bulkDialog?.action === "RESCORE" ? "Re-Score" : bulkDialog?.action === "QUARANTINE" ? "Quarantine" : "Restore"} Submissions`}
            description={
              selectAllFiltered
                ? `This will update ALL ${summary.totalMatched} submissions matching your active filter (server verifies count before applying).`
                : `This will update ${selectedIds.size} selected submission(s) on this page.`
            }
            confirmLabel={`Confirm Bulk ${bulkDialog?.action === "RESCORE" ? "Re-Score" : bulkDialog?.action === "QUARANTINE" ? "Quarantine" : "Restore"}`}
            placeholder="Reason logged in audit_logs for each affected record..."
            pending={bulkMutation.isPending}
            onClose={() => setBulkDialog(null)}
            onConfirm={(reason) =>
              bulkDialog &&
              bulkMutation.mutate({ action: bulkDialog.action, reason })
            }
          />

          <DeleteCandidateDialog
            target={deleteTarget}
            pending={deleteMutation.isPending}
            onClose={() => setDeleteTarget(null)}
            onConfirm={(id) => deleteMutation.mutate(id)}
          />
        </>
      )}
    </div>
  );
}

export default function AdminCandidatesPage() {
  return (
    <RequireAdminSection section="candidates">
      <Suspense
        fallback={
          <Card className="flex h-64 items-center justify-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin text-accent" />
            Loading candidate explorer...
          </Card>
        }
      >
        <CandidatesContent />
      </Suspense>
    </RequireAdminSection>
  );
}
