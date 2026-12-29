"use client";

import {
  type ExpectedAttendanceRow,
  INDIAN_STATES_UTS,
  RRB_ZONES,
  type VacancyRow,
  VERTICAL_CATEGORIES,
  type VerticalCategory,
} from "@repo/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Copy,
  Download,
  FileSpreadsheet,
  Plus,
  Save,
  Search,
  Sparkles,
  Trash2,
  Undo2,
  Upload,
} from "lucide-react";
import {
  type ChangeEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { toast } from "sonner";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import {
  RequireAdminSection,
  useAdminContext,
} from "@/components/admin/admin-shell";
import {
  attendanceToCsv,
  getCutoffBandError,
  parseAttendanceCsv,
  parseVacanciesCsv,
  vacanciesToCsv,
} from "@/components/admin/data/data-csv-utils";
import { VirtualTable } from "@/components/admin/virtual-table";
import { ActionTooltip } from "@/components/ui/action-tooltip";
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
import { QueryErrorState } from "@/components/ui/query-error-state";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { adminApi } from "@/lib/admin-api";
import { downloadTextFile } from "@/lib/download";
import { extractApiError } from "@/lib/http";
import { cn } from "@/lib/utils";

function DataEditorsContent() {
  const { selectedCycleId, selectedCycle } = useAdminContext();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<"attendance" | "vacancies">(
    "attendance",
  );
  const [attendanceRows, setAttendanceRows] = useState<ExpectedAttendanceRow[]>(
    [],
  );
  const [vacancyRows, setVacancyRows] = useState<VacancyRow[]>([]);
  const [serverAttendanceJson, setServerAttendanceJson] = useState("[]");
  const [serverVacancyJson, setServerVacancyJson] = useState("[]");

  const [attSearch, setAttSearch] = useState("");
  const [attCatFilter, setAttCatFilter] = useState<VerticalCategory | "ALL">(
    "ALL",
  );
  const [vacSearch, setVacSearch] = useState("");
  const [vacCatFilter, setVacCatFilter] = useState<VerticalCategory | "ALL">(
    "ALL",
  );

  const [importKind, setImportKind] = useState<
    "attendance" | "vacancies" | null
  >(null);
  const [importText, setImportText] = useState("");
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const [importAttRows, setImportAttRows] = useState<ExpectedAttendanceRow[]>(
    [],
  );
  const [importVacRows, setImportVacRows] = useState<VacancyRow[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const {
    data: attData,
    isError: isAttError,
    error: attError,
    isFetching: isAttFetching,
    refetch: refetchAtt,
  } = useQuery({
    queryKey: ["admin", "attendance", selectedCycleId],
    queryFn: () => adminApi.listAttendance(selectedCycleId),
    enabled: Boolean(selectedCycleId),
  });

  const {
    data: vacData,
    isError: isVacError,
    error: vacError,
    isFetching: isVacFetching,
    refetch: refetchVac,
  } = useQuery({
    queryKey: ["admin", "vacancies", selectedCycleId],
    queryFn: () => adminApi.listVacancies(selectedCycleId),
    enabled: Boolean(selectedCycleId),
  });

  const {
    data: shiftsData,
    isError: isShiftsError,
    error: shiftsError,
    isFetching: isShiftsFetching,
    refetch: refetchShifts,
  } = useQuery({
    queryKey: ["admin", "exam-cycle-shifts", selectedCycleId],
    queryFn: () => adminApi.listCycleShifts(selectedCycleId),
    enabled: Boolean(selectedCycleId),
  });

  useEffect(() => {
    if (attData?.rows) {
      const normalized = attData.rows.map((r) => ({
        shiftKey: r.shiftKey,
        verticalCategory: r.verticalCategory,
        expectedCount: r.expectedCount,
      }));
      setAttendanceRows(normalized);
      setServerAttendanceJson(JSON.stringify(normalized));
    }
  }, [attData?.rows]);

  useEffect(() => {
    if (vacData?.rows) {
      const normalized = vacData.rows.map((r) => ({
        postCode: r.postCode,
        postName: r.postName,
        regionCode: r.regionCode,
        verticalCategory: r.verticalCategory,
        vacancies: r.vacancies,
        cutoffLow: r.cutoffLow,
        cutoffMid: r.cutoffMid,
        cutoffHigh: r.cutoffHigh,
      }));
      setVacancyRows(normalized);
      setServerVacancyJson(JSON.stringify(normalized));
    }
  }, [vacData?.rows]);

  const attDirty = useMemo(
    () => JSON.stringify(attendanceRows) !== serverAttendanceJson,
    [attendanceRows, serverAttendanceJson],
  );
  const vacDirty = useMemo(
    () => JSON.stringify(vacancyRows) !== serverVacancyJson,
    [vacancyRows, serverVacancyJson],
  );
  const anyDirty = attDirty || vacDirty;

  const regionOptions = useMemo(() => {
    const list =
      selectedCycle?.regionType === "RRB_ZONES_21"
        ? RRB_ZONES
        : INDIAN_STATES_UTS;
    return [
      { code: "ALL", label: "ALL — All Regions" },
      ...list.map((r) => ({ code: r.code, label: `${r.code} — ${r.label}` })),
    ];
  }, [selectedCycle?.regionType]);

  const saveAttMutation = useMutation({
    mutationFn: () =>
      adminApi.upsertAttendance(selectedCycleId, { rows: attendanceRows }),
    onSuccess: (res) => {
      toast.success(`Saved ${res.rows.length} attendance rows`);
      const next = res.rows.map((r) => ({
        shiftKey: r.shiftKey,
        verticalCategory: r.verticalCategory,
        expectedCount: r.expectedCount,
      }));
      setServerAttendanceJson(JSON.stringify(next));
      void queryClient.invalidateQueries({
        queryKey: ["admin", "attendance", selectedCycleId],
      });
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const cutoffValidationIssues = useMemo(
    () =>
      vacancyRows
        .map((row, idx) => ({ idx, err: getCutoffBandError(row), row }))
        .filter((x) => x.err !== null),
    [vacancyRows],
  );

  const saveVacMutation = useMutation({
    mutationFn: () => {
      if (cutoffValidationIssues.length > 0) {
        const first = cutoffValidationIssues[0];
        throw new Error(
          `Fix cutoff band on ${first?.row.postCode || `row ${Number(first?.idx ?? 0) + 1}`}: ${first?.err}`,
        );
      }
      return adminApi.upsertVacancies(selectedCycleId, { rows: vacancyRows });
    },
    onSuccess: (res) => {
      toast.success(`Saved ${res.rows.length} vacancy rows`);
      const next = res.rows.map((r) => ({
        postCode: r.postCode,
        postName: r.postName,
        regionCode: r.regionCode,
        verticalCategory: r.verticalCategory,
        vacancies: r.vacancies,
        cutoffLow: r.cutoffLow,
        cutoffMid: r.cutoffMid,
        cutoffHigh: r.cutoffHigh,
      }));
      setServerVacancyJson(JSON.stringify(next));
      void queryClient.invalidateQueries({
        queryKey: ["admin", "vacancies", selectedCycleId],
      });
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const handleSaveActive = useCallback(() => {
    if (!selectedCycleId) return;
    if (activeTab === "attendance") {
      if (attendanceRows.length > 0 && !saveAttMutation.isPending) {
        saveAttMutation.mutate();
      }
    } else if (vacancyRows.length > 0 && !saveVacMutation.isPending) {
      saveVacMutation.mutate();
    }
  }, [
    activeTab,
    attendanceRows.length,
    saveAttMutation,
    saveVacMutation,
    selectedCycleId,
    vacancyRows.length,
  ]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        handleSaveActive();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleSaveActive]);

  const handleDiscard = () => {
    if (activeTab === "attendance") {
      setAttendanceRows(
        JSON.parse(serverAttendanceJson) as ExpectedAttendanceRow[],
      );
      toast.info("Discarded unsaved attendance edits");
    } else {
      setVacancyRows(JSON.parse(serverVacancyJson) as VacancyRow[]);
      toast.info("Discarded unsaved vacancy edits");
    }
  };

  const knownShifts = shiftsData?.shifts ?? [];

  const handleSeedShifts = () => {
    if (knownShifts.length === 0) {
      toast.info("No submissions yet — add shift keys manually or import CSV.");
      return;
    }
    const existingKeys = new Set(
      attendanceRows.map((r) => `${r.shiftKey}||${r.verticalCategory}`),
    );
    const additions: ExpectedAttendanceRow[] = [];
    for (const s of knownShifts) {
      for (const cat of VERTICAL_CATEGORIES) {
        const key = `${s.shiftKey}||${cat}`;
        if (!existingKeys.has(key)) {
          additions.push({
            shiftKey: s.shiftKey,
            verticalCategory: cat,
            expectedCount: Math.max(100, s.candidateCount * 5),
          });
        }
      }
    }
    if (additions.length === 0) {
      toast.info("All known shifts × categories already exist.");
      return;
    }
    setAttendanceRows((prev) => [...prev, ...additions]);
    toast.success(`Added ${additions.length} shift × category rows`);
  };

  const handleLoadSampleVacancies = () => {
    const defaultRegion =
      selectedCycle?.regionType === "RRB_ZONES_21" ? "RRB_PRAYAGRAJ" : "DL";
    setVacancyRows((prev) => [
      ...prev,
      {
        postCode: "ASO-CSS",
        postName: "Assistant Section Officer (CSS)",
        regionCode: defaultRegion,
        verticalCategory: "UR",
        vacancies: 250,
        cutoffLow: "145.00000",
        cutoffMid: "152.00000",
        cutoffHigh: "160.00000",
      },
      {
        postCode: "IT-INSP",
        postName: "Inspector of Income Tax",
        regionCode: "ALL",
        verticalCategory: "OBC",
        vacancies: 180,
        cutoffLow: "140.00000",
        cutoffMid: "147.00000",
        cutoffHigh: "154.00000",
      },
    ]);
  };

  const parseImportContent = (
    kind: "attendance" | "vacancies",
    text: string,
  ) => {
    setImportText(text);
    if (kind === "attendance") {
      const res = parseAttendanceCsv(text);
      setImportAttRows(res.rows);
      setImportVacRows([]);
      setImportErrors(res.errors);
    } else {
      const res = parseVacanciesCsv(text);
      setImportVacRows(res.rows);
      setImportAttRows([]);
      setImportErrors(res.errors);
    }
  };

  const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !importKind) return;
    parseImportContent(importKind, await file.text());
    e.target.value = "";
  };

  const applyImport = (replace: boolean) => {
    if (importKind === "attendance" && importAttRows.length > 0) {
      setAttendanceRows((prev) =>
        replace ? importAttRows : [...prev, ...importAttRows],
      );
      toast.success(
        `${replace ? "Replaced with" : "Appended"} ${importAttRows.length} attendance rows`,
      );
    } else if (importKind === "vacancies" && importVacRows.length > 0) {
      setVacancyRows((prev) =>
        replace ? importVacRows : [...prev, ...importVacRows],
      );
      toast.success(
        `${replace ? "Replaced with" : "Appended"} ${importVacRows.length} vacancy rows`,
      );
    }
    setImportKind(null);
    setImportText("");
    setImportErrors([]);
    setImportAttRows([]);
    setImportVacRows([]);
  };

  const filteredAtt = useMemo(
    () =>
      attendanceRows
        .map((row, origIdx) => ({ row, origIdx }))
        .filter(({ row }) => {
          if (attCatFilter !== "ALL" && row.verticalCategory !== attCatFilter) {
            return false;
          }
          if (
            attSearch.trim() &&
            !row.shiftKey.toLowerCase().includes(attSearch.trim().toLowerCase())
          ) {
            return false;
          }
          return true;
        }),
    [attendanceRows, attCatFilter, attSearch],
  );

  const filteredVac = useMemo(
    () =>
      vacancyRows
        .map((row, origIdx) => ({ row, origIdx }))
        .filter(({ row }) => {
          if (vacCatFilter !== "ALL" && row.verticalCategory !== vacCatFilter) {
            return false;
          }
          const q = vacSearch.trim().toLowerCase();
          if (
            q &&
            !`${row.postCode} ${row.postName} ${row.regionCode}`
              .toLowerCase()
              .includes(q)
          ) {
            return false;
          }
          return true;
        }),
    [vacancyRows, vacCatFilter, vacSearch],
  );

  const totalExpected = attendanceRows.reduce(
    (sum, r) => sum + (Number(r.expectedCount) || 0),
    0,
  );
  const distinctAttShifts = new Set(attendanceRows.map((r) => r.shiftKey)).size;
  const totalSeats = vacancyRows.reduce(
    (sum, r) => sum + (Number(r.vacancies) || 0),
    0,
  );
  const distinctPosts = new Set(vacancyRows.map((r) => r.postCode)).size;

  return (
    <div className="space-y-4">
      <AdminPageHeader
        title="Attendance & Post/Zone Vacancies"
        description="Maintain selection-bias expected shift attendance and cutoff simulator vacancy bands with atomic audited writes (Ctrl+S to save)."
        badge={
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant="neutral" className="tabular-nums">
              {attendanceRows.length} att. · {vacancyRows.length} posts
            </Badge>
            {anyDirty && <Badge variant="warning">Unsaved Changes</Badge>}
          </div>
        }
        secondaryAction={
          (activeTab === "attendance" ? attDirty : vacDirty) ? (
            <Button size="sm" variant="ghost" onClick={handleDiscard}>
              <Undo2 className="h-3.5 w-3.5" />
              Discard
            </Button>
          ) : undefined
        }
        primaryAction={
          <Button
            size="sm"
            disabled={
              !selectedCycleId ||
              (activeTab === "attendance"
                ? attendanceRows.length === 0 || saveAttMutation.isPending
                : vacancyRows.length === 0 || saveVacMutation.isPending)
            }
            onClick={handleSaveActive}
          >
            <Save className="h-3.5 w-3.5" />
            {activeTab === "attendance"
              ? saveAttMutation.isPending
                ? "Saving..."
                : "Save Attendance"
              : saveVacMutation.isPending
                ? "Saving..."
                : "Save Vacancies"}
          </Button>
        }
      />

      {/* Live Summary KPI Strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-3.5">
          <p className="text-[11px] font-medium text-muted-foreground">
            Total Expected Attendance
          </p>
          <p className="mt-1 text-xl font-bold tabular-nums">
            {totalExpected.toLocaleString()}
          </p>
        </Card>
        <Card className="p-3.5">
          <p className="text-[11px] font-medium text-muted-foreground">
            Shifts Covered
          </p>
          <p className="mt-1 text-xl font-bold tabular-nums">
            {distinctAttShifts}
            {knownShifts.length > 0 && (
              <span className="ml-1 text-xs font-normal text-muted-foreground">
                / {knownShifts.length} live
              </span>
            )}
          </p>
        </Card>
        <Card className="p-3.5">
          <p className="text-[11px] font-medium text-muted-foreground">
            Total Vacancy Seats
          </p>
          <p className="mt-1 text-xl font-bold tabular-nums">
            {totalSeats.toLocaleString()}
          </p>
        </Card>
        <Card className="p-3.5">
          <p className="text-[11px] font-medium text-muted-foreground">
            Distinct Posts
          </p>
          <p className="mt-1 text-xl font-bold tabular-nums">
            {distinctPosts}
            <span className="ml-1.5 text-xs font-normal text-muted-foreground">
              {selectedCycle?.regionType === "RRB_ZONES_21"
                ? "21 RRB Zones"
                : "36 States/UTs"}
            </span>
          </p>
        </Card>
      </div>

      {cutoffValidationIssues.length > 0 && activeTab === "vacancies" && (
        <div className="flex items-center gap-2 rounded-lg border border-warning-border bg-warning-soft px-3.5 py-2 text-xs text-warning-foreground">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>
            {cutoffValidationIssues.length} row(s) have invalid cutoff bands
            (ensure <strong>Low &le; Mid &le; High</strong> before saving).
          </span>
        </div>
      )}

      <Tabs
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as "attendance" | "vacancies")}
      >
        <TabsList>
          <TabsTrigger value="attendance">
            Expected Attendance ({attendanceRows.length})
          </TabsTrigger>
          <TabsTrigger value="vacancies">
            Post / Zone Vacancies ({vacancyRows.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="attendance" className="space-y-3">
          {knownShifts.length > 0 && (
            <datalist id="attendance-known-shifts">
              {knownShifts.map((s) => (
                <option key={s.shiftKey} value={s.shiftKey}>
                  {s.candidateCount} submissions
                </option>
              ))}
            </datalist>
          )}
          <Card className="space-y-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-56">
                  <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-muted-foreground" />
                  <Input
                    className="h-8 pl-8 text-xs"
                    placeholder="Filter shift key..."
                    value={attSearch}
                    onChange={(e) => setAttSearch(e.target.value)}
                  />
                </div>
                <Select
                  value={attCatFilter}
                  onValueChange={(v) =>
                    setAttCatFilter(v as VerticalCategory | "ALL")
                  }
                >
                  <SelectTrigger className="h-8 w-32 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">All Categories</SelectItem>
                    {VERTICAL_CATEGORIES.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {knownShifts.length > 0 && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={handleSeedShifts}
                  >
                    <Sparkles className="h-3.5 w-3.5 text-accent" />
                    Seed Known Shifts × 5
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setImportKind("attendance")}
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  Import CSV
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={attendanceRows.length === 0}
                  onClick={() =>
                    downloadTextFile(
                      "expected-attendance.csv",
                      attendanceToCsv(attendanceRows),
                    )
                  }
                >
                  <Download className="h-3.5 w-3.5" />
                  Export
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setAttendanceRows((prev) => [
                      ...prev,
                      {
                        shiftKey: knownShifts[0]?.shiftKey ?? "2026-09-10-S1",
                        verticalCategory: "UR",
                        expectedCount: 1000,
                      },
                    ])
                  }
                >
                  <Plus className="h-3.5 w-3.5" /> Add Row
                </Button>
              </div>
            </div>

            {isAttError && (
              <QueryErrorState
                variant="inline"
                error={attError}
                isRetrying={isAttFetching}
                onRetry={() => void refetchAtt()}
              />
            )}

            {isShiftsError && (
              <QueryErrorState
                variant="inline"
                error={shiftsError}
                isRetrying={isShiftsFetching}
                onRetry={() => void refetchShifts()}
              />
            )}

            <VirtualTable
              rows={filteredAtt}
              getRowKey={(item) =>
                `${item.row.shiftKey}:${item.row.verticalCategory}:${item.origIdx}`
              }
              ariaLabel="Expected attendance editor"
              heightClassName="h-96"
              emptyMessage="No attendance rows match. Click 'Seed Known Shifts × 5', 'Import CSV', or 'Add Row'."
              columns={[
                {
                  key: "shift",
                  header: "Shift Key",
                  width: "1fr",
                  render: ({ row, origIdx }) => (
                    <Input
                      list={
                        knownShifts.length > 0
                          ? "attendance-known-shifts"
                          : undefined
                      }
                      className="h-7 font-mono text-xs"
                      value={row.shiftKey}
                      onChange={(e) => {
                        const value = e.target.value;
                        setAttendanceRows((prev) =>
                          prev.map((r, i) =>
                            i === origIdx ? { ...r, shiftKey: value } : r,
                          ),
                        );
                      }}
                    />
                  ),
                },
                {
                  key: "cat",
                  header: "Category",
                  width: "120px",
                  render: ({ row, origIdx }) => (
                    <Select
                      value={row.verticalCategory}
                      onValueChange={(value) =>
                        setAttendanceRows((prev) =>
                          prev.map((r, i) =>
                            i === origIdx
                              ? {
                                  ...r,
                                  verticalCategory: value as VerticalCategory,
                                }
                              : r,
                          ),
                        )
                      }
                    >
                      <SelectTrigger className="h-7 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {VERTICAL_CATEGORIES.map((c) => (
                          <SelectItem key={c} value={c}>
                            {c}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ),
                },
                {
                  key: "count",
                  header: "Expected Count",
                  width: "140px",
                  render: ({ row, origIdx }) => (
                    <Input
                      type="number"
                      className="h-7 font-mono text-xs tabular-nums"
                      value={row.expectedCount}
                      onChange={(e) => {
                        const value = Math.max(1, Number(e.target.value) || 1);
                        setAttendanceRows((prev) =>
                          prev.map((r, i) =>
                            i === origIdx ? { ...r, expectedCount: value } : r,
                          ),
                        );
                      }}
                    />
                  ),
                },
                {
                  key: "actions",
                  header: "",
                  width: "80px",
                  align: "right",
                  render: ({ row, origIdx }) => (
                    <div className="flex justify-end gap-0.5">
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 w-7 p-0"
                        aria-label="Duplicate row"
                        onClick={() =>
                          setAttendanceRows((prev) => [
                            ...prev.slice(0, origIdx + 1),
                            { ...row },
                            ...prev.slice(origIdx + 1),
                          ])
                        }
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 w-7 p-0 text-danger"
                        aria-label="Delete row"
                        onClick={() =>
                          setAttendanceRows((prev) =>
                            prev.filter((_, i) => i !== origIdx),
                          )
                        }
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ),
                },
              ]}
            />
          </Card>
        </TabsContent>

        <TabsContent value="vacancies" className="space-y-3">
          <Card className="space-y-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-56">
                  <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-muted-foreground" />
                  <Input
                    className="h-8 pl-8 text-xs"
                    placeholder="Search post code, name, region..."
                    value={vacSearch}
                    onChange={(e) => setVacSearch(e.target.value)}
                  />
                </div>
                <Select
                  value={vacCatFilter}
                  onValueChange={(v) =>
                    setVacCatFilter(v as VerticalCategory | "ALL")
                  }
                >
                  <SelectTrigger className="h-8 w-32 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">All Categories</SelectItem>
                    {VERTICAL_CATEGORIES.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {vacancyRows.length === 0 && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={handleLoadSampleVacancies}
                  >
                    <Sparkles className="h-3.5 w-3.5 text-accent" />
                    Load Sample Posts
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setImportKind("vacancies")}
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  Import CSV
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={vacancyRows.length === 0}
                  onClick={() =>
                    downloadTextFile(
                      "post-vacancies.csv",
                      vacanciesToCsv(vacancyRows),
                    )
                  }
                >
                  <Download className="h-3.5 w-3.5" />
                  Export
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setVacancyRows((prev) => [
                      ...prev,
                      {
                        postCode: `P${prev.length + 1}`,
                        postName: "Assistant Section Officer",
                        regionCode: "ALL",
                        verticalCategory: "UR",
                        vacancies: 100,
                        cutoffLow: "140.00000",
                        cutoffMid: "146.00000",
                        cutoffHigh: "152.00000",
                      },
                    ])
                  }
                >
                  <Plus className="h-3.5 w-3.5" /> Add Post
                </Button>
              </div>
            </div>

            {isVacError && (
              <QueryErrorState
                variant="inline"
                error={vacError}
                isRetrying={isVacFetching}
                onRetry={() => void refetchVac()}
              />
            )}

            <VirtualTable
              rows={filteredVac}
              getRowKey={(item) =>
                `${item.row.postCode}:${item.row.regionCode}:${item.row.verticalCategory}:${item.origIdx}`
              }
              ariaLabel="Post and zone vacancy editor"
              heightClassName="h-96"
              emptyMessage="No vacancy rows match. Click 'Load Sample Posts', 'Import CSV', or 'Add Post'."
              columns={[
                {
                  key: "code",
                  header: "Code",
                  width: "86px",
                  render: ({ row, origIdx }) => (
                    <Input
                      className="h-7 font-mono text-xs"
                      value={row.postCode}
                      onChange={(e) => {
                        const value = e.target.value;
                        setVacancyRows((prev) =>
                          prev.map((r, i) =>
                            i === origIdx ? { ...r, postCode: value } : r,
                          ),
                        );
                      }}
                    />
                  ),
                },
                {
                  key: "name",
                  header: "Post Name",
                  width: "1fr",
                  render: ({ row, origIdx }) => (
                    <Input
                      className="h-7 text-xs"
                      value={row.postName}
                      onChange={(e) => {
                        const value = e.target.value;
                        setVacancyRows((prev) =>
                          prev.map((r, i) =>
                            i === origIdx ? { ...r, postName: value } : r,
                          ),
                        );
                      }}
                    />
                  ),
                },
                {
                  key: "region",
                  header: "Region",
                  width: "140px",
                  render: ({ row, origIdx }) => (
                    <Select
                      value={row.regionCode}
                      onValueChange={(value) =>
                        setVacancyRows((prev) =>
                          prev.map((r, i) =>
                            i === origIdx ? { ...r, regionCode: value } : r,
                          ),
                        )
                      }
                    >
                      <SelectTrigger className="h-7 font-mono text-[11px]">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="max-h-64">
                        {regionOptions.map((opt) => (
                          <SelectItem key={opt.code} value={opt.code}>
                            {opt.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ),
                },
                {
                  key: "cat",
                  header: "Cat.",
                  width: "80px",
                  render: ({ row, origIdx }) => (
                    <Select
                      value={row.verticalCategory}
                      onValueChange={(value) =>
                        setVacancyRows((prev) =>
                          prev.map((r, i) =>
                            i === origIdx
                              ? {
                                  ...r,
                                  verticalCategory: value as VerticalCategory,
                                }
                              : r,
                          ),
                        )
                      }
                    >
                      <SelectTrigger className="h-7 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {VERTICAL_CATEGORIES.map((c) => (
                          <SelectItem key={c} value={c}>
                            {c}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ),
                },
                {
                  key: "vac",
                  header: "Seats",
                  width: "76px",
                  render: ({ row, origIdx }) => (
                    <Input
                      type="number"
                      className="h-7 font-mono text-xs tabular-nums"
                      value={row.vacancies}
                      onChange={(e) => {
                        const value = Math.max(0, Number(e.target.value) || 0);
                        setVacancyRows((prev) =>
                          prev.map((r, i) =>
                            i === origIdx ? { ...r, vacancies: value } : r,
                          ),
                        );
                      }}
                    />
                  ),
                },
                {
                  key: "low",
                  header: "Low",
                  width: "92px",
                  render: ({ row, origIdx }) => {
                    const err = getCutoffBandError(row);
                    return (
                      <Input
                        className={cn(
                          "h-7 font-mono text-[11px] tabular-nums",
                          err && "border-danger",
                        )}
                        placeholder="Low"
                        value={row.cutoffLow ?? ""}
                        onChange={(e) => {
                          const value = e.target.value || null;
                          setVacancyRows((prev) =>
                            prev.map((r, i) =>
                              i === origIdx ? { ...r, cutoffLow: value } : r,
                            ),
                          );
                        }}
                      />
                    );
                  },
                },
                {
                  key: "mid",
                  header: "Mid",
                  width: "92px",
                  render: ({ row, origIdx }) => {
                    const err = getCutoffBandError(row);
                    return (
                      <Input
                        className={cn(
                          "h-7 font-mono text-[11px] tabular-nums",
                          err && "border-danger",
                        )}
                        placeholder="Mid"
                        value={row.cutoffMid ?? ""}
                        onChange={(e) => {
                          const value = e.target.value || null;
                          setVacancyRows((prev) =>
                            prev.map((r, i) =>
                              i === origIdx ? { ...r, cutoffMid: value } : r,
                            ),
                          );
                        }}
                      />
                    );
                  },
                },
                {
                  key: "high",
                  header: "High",
                  width: "92px",
                  render: ({ row, origIdx }) => {
                    const err = getCutoffBandError(row);
                    const highInput = (
                      <Input
                        className={cn(
                          "h-7 font-mono text-[11px] tabular-nums",
                          err && "border-danger",
                        )}
                        placeholder="High"
                        value={row.cutoffHigh ?? ""}
                        onChange={(e) => {
                          const value = e.target.value || null;
                          setVacancyRows((prev) =>
                            prev.map((r, i) =>
                              i === origIdx ? { ...r, cutoffHigh: value } : r,
                            ),
                          );
                        }}
                      />
                    );
                    return err ? (
                      <ActionTooltip content={err}>{highInput}</ActionTooltip>
                    ) : (
                      highInput
                    );
                  },
                },
                {
                  key: "actions",
                  header: "",
                  width: "76px",
                  align: "right",
                  render: ({ row, origIdx }) => (
                    <div className="flex justify-end gap-0.5">
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 w-7 p-0"
                        aria-label="Duplicate post"
                        onClick={() =>
                          setVacancyRows((prev) => [
                            ...prev.slice(0, origIdx + 1),
                            { ...row },
                            ...prev.slice(origIdx + 1),
                          ])
                        }
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 w-7 p-0 text-danger"
                        aria-label="Delete post"
                        onClick={() =>
                          setVacancyRows((prev) =>
                            prev.filter((_, i) => i !== origIdx),
                          )
                        }
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ),
                },
              ]}
            />
          </Card>
        </TabsContent>
      </Tabs>

      {/* CSV Import Modal */}
      <Dialog
        open={importKind !== null}
        onOpenChange={(open) => {
          if (!open) {
            setImportKind(null);
            setImportText("");
            setImportErrors([]);
            setImportAttRows([]);
            setImportVacRows([]);
          }
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogTitle>
            Import{" "}
            {importKind === "attendance" ? "Attendance" : "Post Vacancies"} CSV
          </DialogTitle>
          <DialogDescription>
            {importKind === "attendance" ? (
              <>
                Columns: <code>shiftKey,verticalCategory,expectedCount</code>
              </>
            ) : (
              <>
                Columns:{" "}
                <code>
                  postCode,postName,regionCode,verticalCategory,vacancies,cutoffLow,cutoffMid,cutoffHigh
                </code>
              </>
            )}
          </DialogDescription>

          <div className="mt-3 space-y-3">
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.txt"
              className="hidden"
              onChange={handleImportFile}
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload className="h-3.5 w-3.5" />
              Choose CSV File
            </Button>

            <Textarea
              className="min-h-36 font-mono text-xs"
              placeholder="Paste CSV lines here..."
              value={importText}
              onChange={(e) =>
                importKind && parseImportContent(importKind, e.target.value)
              }
            />

            {(importAttRows.length > 0 ||
              importVacRows.length > 0 ||
              importErrors.length > 0) && (
              <div className="space-y-1.5 rounded-lg border border-border bg-surface-muted/30 p-3 text-xs">
                <div className="flex items-center gap-2">
                  <Badge variant="safe">
                    {importKind === "attendance"
                      ? importAttRows.length
                      : importVacRows.length}{" "}
                    valid
                  </Badge>
                  {importErrors.length > 0 && (
                    <Badge variant="reach">
                      {importErrors.length} error(s)
                    </Badge>
                  )}
                </div>
                {importErrors.slice(0, 4).map((err) => (
                  <p key={err} className="font-mono text-[11px] text-danger">
                    {err}
                  </p>
                ))}
              </div>
            )}

            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setImportKind(null)}>
                Cancel
              </Button>
              <Button
                variant="outline"
                disabled={
                  importKind === "attendance"
                    ? importAttRows.length === 0
                    : importVacRows.length === 0
                }
                onClick={() => applyImport(false)}
              >
                Append
              </Button>
              <Button
                disabled={
                  importKind === "attendance"
                    ? importAttRows.length === 0
                    : importVacRows.length === 0
                }
                onClick={() => applyImport(true)}
              >
                Replace All
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function AdminDataPage() {
  return (
    <RequireAdminSection section="data">
      <DataEditorsContent />
    </RequireAdminSection>
  );
}
