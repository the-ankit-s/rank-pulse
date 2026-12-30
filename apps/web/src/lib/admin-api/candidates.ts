import type {
  CandidateBulkActionInput,
  CandidateBulkActionResult,
  CandidateExplorerFilter,
  CandidateExplorerQuery,
  CandidateExplorerResponse,
  CandidateHtmlPreviewResponse,
  CandidateInspectResponse,
  CandidateProfileUpdateInput,
  CandidateQuarantineToggleInput,
  CandidateRescoreResult,
  CandidateTagUpdateInput,
  ProfileChangeResolveInput,
  ProfileChangeStatus,
} from "@repo/shared";
import { apiHttp } from "../http";
import { cleanQueryParams, downloadBlob, extractFilename } from "./helpers";
import type {
  CandidateLookupRow,
  ProfileChangeRequestRow,
  ProfileChangeRequestsResponse,
} from "./types";

export const candidatesAdminApi = {
  exploreCandidates: (query: CandidateExplorerQuery) =>
    apiHttp<CandidateExplorerResponse>("/api/admin/candidates", {
      query: query as unknown as Record<string, string | number | boolean>,
    }),
  inspectCandidate: (id: string) =>
    apiHttp<CandidateInspectResponse>(`/api/admin/candidates/${id}/inspect`),
  resetCandidatePasscode: (id: string, reason: string) =>
    apiHttp<{ id: string; hasPasscode: boolean }>(
      `/api/admin/candidates/${id}/reset-passcode`,
      { method: "POST", body: { reason } },
    ),
  unclaimCandidate: (id: string, reason: string) =>
    apiHttp<{ id: string; unclaimed: boolean; previousUserId: string }>(
      `/api/admin/candidates/${id}/unclaim`,
      { method: "POST", body: { reason } },
    ),
  updateCandidateProfile: (id: string, body: CandidateProfileUpdateInput) =>
    apiHttp<{ candidate: CandidateLookupRow }>(
      `/api/admin/candidates/${id}/profile`,
      { method: "PATCH", body },
    ),
  toggleCandidateQuarantine: (
    id: string,
    body: CandidateQuarantineToggleInput,
  ) =>
    apiHttp<{ submissionId: string; isQuarantined: boolean }>(
      `/api/admin/candidates/${id}/quarantine-toggle`,
      { method: "POST", body },
    ),
  rescoreCandidate: (id: string, reason?: string) =>
    apiHttp<CandidateRescoreResult>(`/api/admin/candidates/${id}/rescore`, {
      method: "POST",
      body: reason ? { reason } : {},
    }),
  previewCandidateHtml: (id: string) =>
    apiHttp<CandidateHtmlPreviewResponse>(
      `/api/admin/candidates/${id}/html-preview`,
    ),
  readCandidateHtmlText: (id: string): Promise<string> =>
    apiHttp<string, "text">(`/api/admin/candidates/${id}/html`, {
      responseType: "text",
      timeout: 30_000,
    }),
  downloadCandidateHtml: async (id: string, rollNumber?: string) => {
    const res = await apiHttp.raw(`/api/admin/candidates/${id}/html`, {
      responseType: "blob",
      timeout: 30_000,
    });
    if (!res._data) {
      throw new Error("Empty candidate HTML response");
    }
    downloadBlob(
      res._data as Blob,
      `candidate-${(rollNumber ?? id).replace(/[^a-zA-Z0-9_-]/g, "_")}.html`,
    );
  },
  bulkCandidateAction: (body: CandidateBulkActionInput) =>
    apiHttp<CandidateBulkActionResult>("/api/admin/candidates/bulk-action", {
      method: "POST",
      body,
    }),
  exportCandidatesCsv: async (
    filter: CandidateExplorerFilter & { sort?: string },
  ) => {
    const res = await apiHttp.raw("/api/admin/candidates/export", {
      query: cleanQueryParams(filter),
      responseType: "blob",
      timeout: 30_000,
    });
    if (!res._data) {
      throw new Error("Empty CSV export response");
    }
    downloadBlob(
      res._data as Blob,
      extractFilename(
        res.headers.get("content-disposition"),
        "candidates-export.csv",
      ),
    );
  },
  lookupCandidates: (rollNumber: string, examCycleId?: string) =>
    apiHttp<{ candidates: CandidateLookupRow[] }>(
      "/api/admin/candidates/lookup",
      {
        query: {
          rollNumber,
          ...(examCycleId ? { examCycleId } : {}),
        },
      },
    ),
  updateCandidateTags: (submissionId: string, body: CandidateTagUpdateInput) =>
    apiHttp<{ candidate: CandidateLookupRow }>(
      `/api/admin/candidates/${submissionId}/tags`,
      { method: "PATCH", body },
    ),
  deleteCandidate: (submissionId: string) =>
    apiHttp<{ deleted: boolean; submissionId: string }>(
      `/api/admin/candidates/${submissionId}`,
      { method: "DELETE" },
    ),

  listProfileChangeRequests: (
    examCycleId: string,
    status: ProfileChangeStatus | "ALL" = "PENDING",
  ) =>
    apiHttp<ProfileChangeRequestsResponse>(
      "/api/admin/candidates/change-requests",
      { query: { examCycleId, status } },
    ),
  resolveProfileChangeRequest: (id: string, body: ProfileChangeResolveInput) =>
    apiHttp<{ request: ProfileChangeRequestRow }>(
      `/api/admin/candidates/change-requests/${id}/resolve`,
      { method: "POST", body },
    ),
};
