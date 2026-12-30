import type {
  ImportDiscoveryUrlInput,
  LatestExamDetailDto,
  LatestExamLifecycle,
  LatestExamScanMode,
  LatestExamStatus,
  LatestExamsKpiCountsDto,
  LatestExamsScanStatusDto,
  LatestExamsSettingsDto,
  UpdateLatestExamInput,
  UpdateLatestExamsSettingsInput,
} from "@repo/shared";
import { apiHttp } from "../http";

export const latestExamsAdminApi = {
  listAdminLatestExams: (params?: {
    status?: LatestExamStatus | "ALL";
    lifecycle?: LatestExamLifecycle | "ALL";
    board?: string;
    q?: string;
  }) =>
    apiHttp<{
      items: LatestExamDetailDto[];
      kpis: LatestExamsKpiCountsDto;
      settings: LatestExamsSettingsDto;
      scanStatus: LatestExamsScanStatusDto;
    }>("/api/admin/latest-exams", {
      query: {
        status: params?.status ?? "ALL",
        lifecycle: params?.lifecycle ?? "ALL",
        board: params?.board ?? "ALL",
        ...(params?.q?.trim() ? { q: params.q.trim() } : {}),
      },
    }),
  getLatestExamsScanStatus: () =>
    apiHttp<{ scanStatus: LatestExamsScanStatusDto }>(
      "/api/admin/latest-exams/scan-status",
    ),
  scanLatestExamsNow: (mode: LatestExamScanMode = "FULL_ACTIVE") =>
    apiHttp<{
      started: boolean;
      scanStatus: LatestExamsScanStatusDto;
    }>("/api/admin/latest-exams/scan-now", {
      method: "POST",
      body: { mode },
    }),
  stopLatestExamsScan: () =>
    apiHttp<{ scanStatus: LatestExamsScanStatusDto }>(
      "/api/admin/latest-exams/scan-stop",
      { method: "POST" },
    ),
  purgeExpiredLatestExams: () =>
    apiHttp<{ purgedCount: number }>("/api/admin/latest-exams/purge-expired", {
      method: "POST",
    }),
  resyncLatestExam: (id: string) =>
    apiHttp<{
      item: LatestExamDetailDto;
      changed: boolean;
      updateNote: string | null;
    }>(`/api/admin/latest-exams/${id}/resync`, { method: "POST" }),
  bumpLatestExam: (id: string) =>
    apiHttp<{ item: LatestExamDetailDto }>(
      `/api/admin/latest-exams/${id}/bump`,
      { method: "POST" },
    ),
  importLatestExamUrl: (body: ImportDiscoveryUrlInput) =>
    apiHttp<{
      item: LatestExamDetailDto;
      inserted: boolean;
      updated: boolean;
      updateNote: string | null;
    }>("/api/admin/latest-exams/import-url", { method: "POST", body }),
  updateLatestExamsSettings: (body: UpdateLatestExamsSettingsInput) =>
    apiHttp<{ settings: LatestExamsSettingsDto }>(
      "/api/admin/latest-exams/settings",
      { method: "PATCH", body },
    ),
  updateLatestExam: (id: string, body: UpdateLatestExamInput) =>
    apiHttp<{ item: LatestExamDetailDto }>(`/api/admin/latest-exams/${id}`, {
      method: "PATCH",
      body,
    }),
  deleteLatestExam: (id: string) =>
    apiHttp<{ deleted: boolean; id: string }>(`/api/admin/latest-exams/${id}`, {
      method: "DELETE",
    }),
  bulkActionLatestExams: (body: {
    ids: string[];
    action: "PUBLISH" | "HIDE" | "DELETE";
  }) =>
    apiHttp<{
      action: "PUBLISH" | "HIDE" | "DELETE";
      affectedCount: number;
      affectedIds: string[];
    }>("/api/admin/latest-exams/bulk-action", {
      method: "POST",
      body,
    }),
};
