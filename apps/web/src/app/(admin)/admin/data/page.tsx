"use client";

import {
  type ExpectedAttendanceRow,
  type VacancyRow,
  VERTICAL_CATEGORIES,
} from "@repo/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Save, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import {
  RequireAdminSection,
  useAdminContext,
} from "@/components/admin/admin-shell";
import { VirtualTable } from "@/components/admin/virtual-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { adminApi } from "@/lib/admin-api";
import { extractApiError } from "@/lib/http";

function DataEditorsContent() {
  const { selectedCycleId } = useAdminContext();
  const queryClient = useQueryClient();

  const [attendanceRows, setAttendanceRows] = useState<ExpectedAttendanceRow[]>(
    [],
  );
  const [vacancyRows, setVacancyRows] = useState<VacancyRow[]>([]);

  const { data: attData } = useQuery({
    queryKey: ["admin", "attendance", selectedCycleId],
    queryFn: () => adminApi.listAttendance(selectedCycleId),
    enabled: Boolean(selectedCycleId),
  });

  const { data: vacData } = useQuery({
    queryKey: ["admin", "vacancies", selectedCycleId],
    queryFn: () => adminApi.listVacancies(selectedCycleId),
    enabled: Boolean(selectedCycleId),
  });

  useEffect(() => {
    if (attData?.rows) {
      setAttendanceRows(
        attData.rows.map((r) => ({
          shiftKey: r.shiftKey,
          verticalCategory: r.verticalCategory,
          expectedCount: r.expectedCount,
        })),
      );
    }
  }, [attData?.rows]);

  useEffect(() => {
    if (vacData?.rows) {
      setVacancyRows(
        vacData.rows.map((r) => ({
          postCode: r.postCode,
          postName: r.postName,
          regionCode: r.regionCode,
          verticalCategory: r.verticalCategory,
          vacancies: r.vacancies,
          cutoffLow: r.cutoffLow,
          cutoffMid: r.cutoffMid,
          cutoffHigh: r.cutoffHigh,
        })),
      );
    }
  }, [vacData?.rows]);

  const saveAttMutation = useMutation({
    mutationFn: () =>
      adminApi.upsertAttendance(selectedCycleId, { rows: attendanceRows }),
    onSuccess: (res) => {
      toast.success(`Saved ${res.rows.length} attendance rows`);
      void queryClient.invalidateQueries({
        queryKey: ["admin", "attendance", selectedCycleId],
      });
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  const saveVacMutation = useMutation({
    mutationFn: () =>
      adminApi.upsertVacancies(selectedCycleId, { rows: vacancyRows }),
    onSuccess: (res) => {
      toast.success(`Saved ${res.rows.length} vacancy rows`);
      void queryClient.invalidateQueries({
        queryKey: ["admin", "vacancies", selectedCycleId],
      });
    },
    onError: (err) => toast.error(extractApiError(err).message),
  });

  return (
    <div className="space-y-4">
      <AdminPageHeader
        title="Attendance & Post/Zone Vacancies"
        description="Maintain selection-bias expected shift attendance and cutoff simulator vacancy bands inside atomic audited transactions."
        badge={
          <Badge variant="neutral" className="tabular-nums">
            {attendanceRows.length} att. · {vacancyRows.length} posts
          </Badge>
        }
      />

      <Tabs defaultValue="attendance">
        <TabsList>
          <TabsTrigger value="attendance">
            Expected Attendance ({attendanceRows.length})
          </TabsTrigger>
          <TabsTrigger value="vacancies">
            Post / Zone Vacancies ({vacancyRows.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="attendance" className="space-y-3">
          <Card className="space-y-3 p-4">
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  setAttendanceRows((prev) => [
                    ...prev,
                    {
                      shiftKey: "2026-09-10-S1",
                      verticalCategory: "UR",
                      expectedCount: 1000,
                    },
                  ])
                }
              >
                <Plus className="h-3.5 w-3.5" /> Add Row
              </Button>
              <Button
                size="sm"
                disabled={
                  !selectedCycleId ||
                  attendanceRows.length === 0 ||
                  saveAttMutation.isPending
                }
                onClick={() => saveAttMutation.mutate()}
              >
                <Save className="h-3.5 w-3.5" /> Save Attendance
              </Button>
            </div>

            <VirtualTable
              rows={attendanceRows}
              getRowKey={(r, i) => `${r.shiftKey}:${r.verticalCategory}:${i}`}
              ariaLabel="Expected attendance editor"
              heightClassName="h-80"
              emptyMessage="No attendance rows yet. Click 'Add Row' to start."
              columns={[
                {
                  key: "shift",
                  header: "Shift Key",
                  width: "1fr",
                  render: (r, idx) => (
                    <Input
                      className="h-7 font-mono text-xs"
                      value={r.shiftKey}
                      onChange={(e) => {
                        const value = e.target.value;
                        setAttendanceRows((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, shiftKey: value } : row,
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
                  render: (r, idx) => (
                    <Select
                      value={r.verticalCategory}
                      onValueChange={(value) =>
                        setAttendanceRows((prev) =>
                          prev.map((row, i) =>
                            i === idx
                              ? {
                                  ...row,
                                  verticalCategory:
                                    value as ExpectedAttendanceRow["verticalCategory"],
                                }
                              : row,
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
                  render: (r, idx) => (
                    <Input
                      type="number"
                      className="h-7 font-mono text-xs"
                      value={r.expectedCount}
                      onChange={(e) => {
                        const value = Math.max(1, Number(e.target.value) || 1);
                        setAttendanceRows((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, expectedCount: value } : row,
                          ),
                        );
                      }}
                    />
                  ),
                },
                {
                  key: "del",
                  header: "",
                  width: "52px",
                  align: "right",
                  render: (_r, idx) => (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        setAttendanceRows((prev) =>
                          prev.filter((_, i) => i !== idx),
                        )
                      }
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  ),
                },
              ]}
            />
          </Card>
        </TabsContent>

        <TabsContent value="vacancies" className="space-y-3">
          <Card className="space-y-3 p-4">
            <div className="flex flex-wrap justify-end gap-2">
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
              <Button
                size="sm"
                disabled={
                  !selectedCycleId ||
                  vacancyRows.length === 0 ||
                  saveVacMutation.isPending
                }
                onClick={() => saveVacMutation.mutate()}
              >
                <Save className="h-3.5 w-3.5" /> Save Vacancies
              </Button>
            </div>

            <VirtualTable
              rows={vacancyRows}
              getRowKey={(r, i) =>
                `${r.postCode}:${r.regionCode}:${r.verticalCategory}:${i}`
              }
              ariaLabel="Post and zone vacancy editor"
              heightClassName="h-80"
              emptyMessage="No vacancy rows yet. Click 'Add Post' to start."
              columns={[
                {
                  key: "code",
                  header: "Code",
                  width: "80px",
                  render: (r, idx) => (
                    <Input
                      className="h-7 font-mono text-xs"
                      value={r.postCode}
                      onChange={(e) => {
                        const value = e.target.value;
                        setVacancyRows((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, postCode: value } : row,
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
                  render: (r, idx) => (
                    <Input
                      className="h-7 text-xs"
                      value={r.postName}
                      onChange={(e) => {
                        const value = e.target.value;
                        setVacancyRows((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, postName: value } : row,
                          ),
                        );
                      }}
                    />
                  ),
                },
                {
                  key: "region",
                  header: "Region",
                  width: "90px",
                  render: (r, idx) => (
                    <Input
                      className="h-7 font-mono text-xs"
                      value={r.regionCode}
                      onChange={(e) => {
                        const value = e.target.value;
                        setVacancyRows((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, regionCode: value } : row,
                          ),
                        );
                      }}
                    />
                  ),
                },
                {
                  key: "cat",
                  header: "Cat.",
                  width: "86px",
                  render: (r, idx) => (
                    <Select
                      value={r.verticalCategory}
                      onValueChange={(value) =>
                        setVacancyRows((prev) =>
                          prev.map((row, i) =>
                            i === idx
                              ? {
                                  ...row,
                                  verticalCategory:
                                    value as VacancyRow["verticalCategory"],
                                }
                              : row,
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
                  render: (r, idx) => (
                    <Input
                      type="number"
                      className="h-7 font-mono text-xs"
                      value={r.vacancies}
                      onChange={(e) => {
                        const value = Math.max(0, Number(e.target.value) || 0);
                        setVacancyRows((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, vacancies: value } : row,
                          ),
                        );
                      }}
                    />
                  ),
                },
                {
                  key: "mid",
                  header: "Mid Cutoff",
                  width: "105px",
                  render: (r, idx) => (
                    <Input
                      className="h-7 font-mono text-xs"
                      value={r.cutoffMid ?? ""}
                      onChange={(e) => {
                        const value = e.target.value || null;
                        setVacancyRows((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, cutoffMid: value } : row,
                          ),
                        );
                      }}
                    />
                  ),
                },
                {
                  key: "del",
                  header: "",
                  width: "44px",
                  align: "right",
                  render: (_r, idx) => (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        setVacancyRows((prev) =>
                          prev.filter((_, i) => i !== idx),
                        )
                      }
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  ),
                },
              ]}
            />
          </Card>
        </TabsContent>
      </Tabs>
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
