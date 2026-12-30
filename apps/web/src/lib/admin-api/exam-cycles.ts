import type {
  ApproveDiscoveryInput,
  CreateExamBlueprintInput,
  CreateExamCycleInput,
  CycleShiftSummary,
  DiscoveryItemDto,
  DiscoveryListFilter,
  DiscoverySettingsDto,
  DismissDiscoveryInput,
  ExamBlueprintDto,
  ImportDiscoveryUrlInput,
  UpdateDiscoverySettingsInput,
  UpdateExamBlueprintInput,
  UpdateExamCycleInput,
} from "@repo/shared";
import { apiHttp } from "../http";
import type { AdminExamCycle, AdminOverviewResponse } from "./types";

export const examCyclesAdminApi = {
  getOverview: (examCycleId: string) =>
    apiHttp<AdminOverviewResponse>(`/api/admin/overview/${examCycleId}`),
  refreshRanks: (examCycleId: string) =>
    apiHttp<{ examCycleId: string; rankRefreshAt: string | null }>(
      `/api/admin/exam-cycles/${examCycleId}/refresh-ranks`,
      { method: "POST" },
    ),
  listExamCycles: () =>
    apiHttp<{ examCycles: AdminExamCycle[] }>("/api/admin/exam-cycles"),
  createExamCycle: (body: CreateExamCycleInput) =>
    apiHttp<{ examCycle: AdminExamCycle }>("/api/admin/exam-cycles", {
      method: "POST",
      body,
    }),
  updateExamCycle: (id: string, body: UpdateExamCycleInput) =>
    apiHttp<{ examCycle: AdminExamCycle }>(`/api/admin/exam-cycles/${id}`, {
      method: "PATCH",
      body,
    }),
  deleteExamCycle: (id: string, confirmSlug: string) =>
    apiHttp<{
      deleted: boolean;
      examCycleId: string;
      slug: string;
      deletedCounts: Record<string, number>;
    }>(`/api/admin/exam-cycles/${id}`, {
      method: "DELETE",
      query: { confirmSlug },
    }),

  listDiscoveryItems: (status: DiscoveryListFilter = "NEW") =>
    apiHttp<{
      items: DiscoveryItemDto[];
      newCount: number;
      pendingCount: number;
      settings: DiscoverySettingsDto;
    }>("/api/admin/exam-discovery", { query: { status } }),
  scanDiscoveryNow: (deep = false) =>
    apiHttp<{
      summary: {
        status: "OK" | "NOT_MODIFIED" | "BLOCKED" | "ERROR";
        inserted: number;
        merged: number;
        skippedExisting: number;
        scannedCount: number;
        notModifiedSources: string[];
        ranFallback: boolean;
        errors: string[];
      };
      settings: DiscoverySettingsDto;
    }>("/api/admin/exam-discovery/scan-now", {
      method: "POST",
      body: { deep },
    }),
  markDiscoverySeen: (ids?: string[]) =>
    apiHttp<{ markedCount: number }>("/api/admin/exam-discovery/mark-seen", {
      method: "POST",
      body: ids ? { ids } : {},
    }),
  setDiscoveryFastWatch: (durationMinutes: number) =>
    apiHttp<{ settings: DiscoverySettingsDto }>(
      "/api/admin/exam-discovery/fast-watch",
      { method: "POST", body: { durationMinutes } },
    ),
  importDiscoveryUrl: (body: ImportDiscoveryUrlInput) =>
    apiHttp<{ item: DiscoveryItemDto; inserted: boolean }>(
      "/api/admin/exam-discovery/import-url",
      { method: "POST", body },
    ),
  updateDiscoverySettings: (body: UpdateDiscoverySettingsInput) =>
    apiHttp<{ settings: DiscoverySettingsDto }>(
      "/api/admin/exam-discovery/settings",
      { method: "PATCH", body },
    ),
  approveDiscoveryItem: (id: string, body: ApproveDiscoveryInput) =>
    apiHttp<{ item: DiscoveryItemDto | null; examCycle: AdminExamCycle }>(
      `/api/admin/exam-discovery/${id}/approve`,
      { method: "POST", body },
    ),
  dismissDiscoveryItem: (id: string, body: DismissDiscoveryInput) =>
    apiHttp<{ item: DiscoveryItemDto | null }>(
      `/api/admin/exam-discovery/${id}/dismiss`,
      { method: "POST", body },
    ),

  listExamBlueprints: () =>
    apiHttp<{ blueprints: ExamBlueprintDto[] }>("/api/admin/exam-blueprints"),
  createExamBlueprint: (body: CreateExamBlueprintInput) =>
    apiHttp<{ blueprint: ExamBlueprintDto }>("/api/admin/exam-blueprints", {
      method: "POST",
      body,
    }),
  updateExamBlueprint: (id: string, body: UpdateExamBlueprintInput) =>
    apiHttp<{ blueprint: ExamBlueprintDto }>(
      `/api/admin/exam-blueprints/${id}`,
      { method: "PATCH", body },
    ),
  deleteExamBlueprint: (id: string) =>
    apiHttp<{ deleted: boolean; id: string; slugKey: string }>(
      `/api/admin/exam-blueprints/${id}`,
      { method: "DELETE" },
    ),
  reapplyBlueprintsToDiscovery: () =>
    apiHttp<{ scanned: number; matched: number; cleared: number }>(
      "/api/admin/exam-blueprints/reapply-discovery",
      { method: "POST" },
    ),

  listCycleShifts: (examCycleId: string) =>
    apiHttp<{ examCycleId: string; shifts: CycleShiftSummary[] }>(
      `/api/admin/exam-cycles/${examCycleId}/shifts`,
    ),
};
