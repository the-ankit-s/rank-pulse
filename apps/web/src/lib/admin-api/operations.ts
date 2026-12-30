import type {
  AdminSecurityPostureDto,
  AttendanceBatchInput,
  AuditLogFacetsResponse,
  AuditLogQuery,
  BroadcastNoteInput,
  BroadcastNoteUpdateInput,
  DeadLetterListResponse,
  DlqBulkReplayInput,
  DlqBulkReplayResult,
  DlqJobsQuery,
  FetchQueueAdminStatus,
  FetchQueueBulkRetryInput,
  FetchQueueBulkRetryResult,
  FetchQueueJobDetailResponse,
  FetchQueueJobsQuery,
  FetchQueueJobsResponse,
  HostControllerSnapshot,
  QuarantineAction,
  QuarantineBulkActionInput,
  QuarantineBulkActionResult,
  QuarantineCounts,
  QuarantineDecisionReason,
  QuarantineDuplicateResolution,
  QuarantineHtmlPreviewResponse,
  QuarantineRetryParseResult,
  QuarantineStatus,
  RuntimeSettingsDto,
  RuntimeSettingsUpdateInput,
  TelegramSettingsDto,
  TelegramSettingsUpdateInput,
  TelegramVerifyTokenResult,
  VacancyBatchInput,
} from "@repo/shared";
import { apiHttp } from "../http";
import { cleanQueryParams, downloadBlob, extractFilename } from "./helpers";
import type {
  AttendanceRowDb,
  AuditLogRow,
  BroadcastNoteRow,
  QuarantineRow,
  VacancyRowDb,
} from "./types";

export const operationsAdminApi = {
  listQuarantine: (examCycleId: string) =>
    apiHttp<{
      examCycleId: string;
      items: QuarantineRow[];
      counts: QuarantineCounts;
    }>(`/api/admin/quarantine/${examCycleId}`),
  previewQuarantineHtml: (id: string) =>
    apiHttp<QuarantineHtmlPreviewResponse>(
      `/api/admin/quarantine/${id}/html-preview`,
    ),
  retryParseQuarantine: (id: string) =>
    apiHttp<QuarantineRetryParseResult>(
      `/api/admin/quarantine/${id}/retry-parse`,
      { method: "POST" },
    ),
  bulkQuarantineAction: (body: QuarantineBulkActionInput) =>
    apiHttp<QuarantineBulkActionResult>("/api/admin/quarantine/bulk-action", {
      method: "POST",
      body,
    }),
  reviewQuarantine: (
    id: string,
    body: {
      status?: Exclude<QuarantineStatus, "PENDING">;
      action?: QuarantineAction;
      decisionReason?: QuarantineDecisionReason;
      duplicateResolution?: QuarantineDuplicateResolution;
      resolutionNote?: string;
    },
  ) =>
    apiHttp<{ item: QuarantineRow }>(`/api/admin/quarantine/${id}`, {
      method: "PATCH",
      body,
    }),

  listAttendance: (examCycleId: string) =>
    apiHttp<{ examCycleId: string; rows: AttendanceRowDb[] }>(
      `/api/admin/attendance/${examCycleId}`,
    ),
  upsertAttendance: (examCycleId: string, body: AttendanceBatchInput) =>
    apiHttp<{ examCycleId: string; rows: AttendanceRowDb[] }>(
      `/api/admin/attendance/${examCycleId}`,
      { method: "PUT", body },
    ),

  listVacancies: (examCycleId: string) =>
    apiHttp<{ examCycleId: string; rows: VacancyRowDb[] }>(
      `/api/admin/vacancies/${examCycleId}`,
    ),
  upsertVacancies: (examCycleId: string, body: VacancyBatchInput) =>
    apiHttp<{ examCycleId: string; rows: VacancyRowDb[] }>(
      `/api/admin/vacancies/${examCycleId}`,
      { method: "PUT", body },
    ),

  listBroadcasts: (examCycleId: string) =>
    apiHttp<{ examCycleId: string; notes: BroadcastNoteRow[] }>(
      `/api/admin/broadcasts/${examCycleId}`,
    ),
  createBroadcast: (examCycleId: string, body: BroadcastNoteInput) =>
    apiHttp<{ note: BroadcastNoteRow }>(
      `/api/admin/broadcasts/${examCycleId}`,
      { method: "POST", body },
    ),
  updateBroadcast: (id: string, body: BroadcastNoteUpdateInput) =>
    apiHttp<{ note: BroadcastNoteRow }>(`/api/admin/broadcasts/${id}`, {
      method: "PATCH",
      body,
    }),

  getFetchQueueStatus: (examCycleId?: string) =>
    apiHttp<FetchQueueAdminStatus>("/api/admin/fetch-queue/status", {
      query: examCycleId && examCycleId !== "all" ? { examCycleId } : undefined,
    }),
  listFetchQueueJobs: (query: Partial<FetchQueueJobsQuery>) =>
    apiHttp<FetchQueueJobsResponse>("/api/admin/fetch-queue/jobs", { query }),
  getFetchQueueJobDetail: (jobId: string) =>
    apiHttp<FetchQueueJobDetailResponse>(
      `/api/admin/fetch-queue/jobs/${jobId}`,
    ),
  retryFetchJob: (jobId: string, reason: string) =>
    apiHttp<{ ok: true; status: "QUEUED"; jobId: string }>(
      `/api/admin/fetch-queue/jobs/${jobId}/retry`,
      { method: "POST", body: { reason } },
    ),
  releaseFetchJobLock: (jobId: string, reason: string) =>
    apiHttp<{ ok: true; status: "QUEUED"; jobId: string }>(
      `/api/admin/fetch-queue/jobs/${jobId}/release-lock`,
      { method: "POST", body: { reason } },
    ),
  cancelFetchJob: (jobId: string, reason: string) =>
    apiHttp<{ ok: true; status: "FAILED"; jobId: string }>(
      `/api/admin/fetch-queue/jobs/${jobId}/cancel`,
      { method: "POST", body: { reason } },
    ),
  bulkRetryFetchJobs: (body: FetchQueueBulkRetryInput) =>
    apiHttp<FetchQueueBulkRetryResult>(
      "/api/admin/fetch-queue/jobs/bulk-retry",
      { method: "POST", body },
    ),
  resetHostBreaker: (host: string, reason: string) =>
    apiHttp<{ host: HostControllerSnapshot }>(
      `/api/admin/fetch-queue/hosts/${encodeURIComponent(host)}/reset-breaker`,
      { method: "POST", body: { reason } },
    ),
  listDlqJobs: (query: Partial<DlqJobsQuery>) =>
    apiHttp<DeadLetterListResponse>("/api/admin/fetch-queue/dlq", {
      query: cleanQueryParams(query as Record<string, unknown>),
    }),
  replayDlqJob: (dlqId: string, reason?: string) =>
    apiHttp<{
      ok: true;
      dlqId: string;
      fetchJobId: string | null;
      status: "REPLAYED";
    }>(`/api/admin/fetch-queue/dlq/${dlqId}/replay`, {
      method: "POST",
      body: { reason },
    }),
  bulkReplayDlqJobs: (body: DlqBulkReplayInput) =>
    apiHttp<DlqBulkReplayResult>("/api/admin/fetch-queue/dlq/bulk-replay", {
      method: "POST",
      body,
    }),
  acknowledgeDlqJob: (dlqId: string, reason?: string) =>
    apiHttp<{ ok: true; dlqId: string; status: "ACKNOWLEDGED" }>(
      `/api/admin/fetch-queue/dlq/${dlqId}/acknowledge`,
      { method: "POST", body: { reason } },
    ),
  discardDlqJob: (dlqId: string, reason: string) =>
    apiHttp<{ ok: true; dlqId: string; status: "DISCARDED" }>(
      `/api/admin/fetch-queue/dlq/${dlqId}/discard`,
      { method: "POST", body: { reason } },
    ),
  getAlertsStatus: () =>
    apiHttp<{
      telegramConfigured: boolean;
      dlqThreshold: number;
      cooldownMs: number;
      activeAlerts: Array<{
        alertKey: string;
        severity: "critical" | "warning";
        title: string;
        summary: string;
        firstFiredAt: string;
        lastSentAt: string;
      }>;
      readiness: {
        status: "ok" | "degraded" | "draining" | "unhealthy";
        database: {
          configured: boolean;
          ok: boolean;
          latencyMs: number | null;
        };
        redis: { configured: boolean; ok: boolean | null };
        worker: {
          enabled: boolean;
          heartbeatAgeSec: number | null;
          stale: boolean;
        };
        aggregator: { heartbeatAgeSec: number | null; stale: boolean };
        queue: { dlqOpenCount: number; staleLocksCount: number };
        shutdown: { draining: boolean };
        timestamp: string;
      };
    }>("/api/admin/alerts/status"),
  sendTestAlert: () =>
    apiHttp<{ ok: boolean; channel?: string; error?: string }>(
      "/api/admin/alerts/test",
      { method: "POST" },
    ),
  getTelegramSettings: () =>
    apiHttp<{ settings: TelegramSettingsDto }>("/api/admin/alerts/settings"),
  updateTelegramSettings: (body: TelegramSettingsUpdateInput) =>
    apiHttp<{ settings: TelegramSettingsDto }>("/api/admin/alerts/settings", {
      method: "PUT",
      body,
    }),
  verifyTelegramToken: (botToken?: string) =>
    apiHttp<TelegramVerifyTokenResult>("/api/admin/alerts/verify-token", {
      method: "POST",
      body: botToken ? { botToken } : {},
    }),
  getRuntimeSettings: () =>
    apiHttp<{
      settings: RuntimeSettingsDto;
      securityPosture?: AdminSecurityPostureDto;
    }>("/api/admin/runtime-settings"),
  updateRuntimeSettings: (body: RuntimeSettingsUpdateInput) =>
    apiHttp<{ settings: RuntimeSettingsDto }>("/api/admin/runtime-settings", {
      method: "PATCH",
      body,
    }),

  getAuditLogFacets: () =>
    apiHttp<AuditLogFacetsResponse>("/api/admin/audit-logs/facets"),
  exportAuditLogsCsv: async (query: Partial<AuditLogQuery>) => {
    const res = await apiHttp.raw("/api/admin/audit-logs/export", {
      query: cleanQueryParams(query),
      responseType: "blob",
      timeout: 30_000,
    });
    if (!res._data) {
      throw new Error("Empty audit CSV response");
    }
    downloadBlob(
      res._data as Blob,
      extractFilename(res.headers.get("content-disposition"), "audit-logs.csv"),
    );
  },

  listAuditLogs: (query: Partial<AuditLogQuery>) =>
    apiHttp<{
      logs: AuditLogRow[];
      total: number;
      limit: number;
      offset: number;
    }>("/api/admin/audit-logs", { query: cleanQueryParams(query) }),
};
