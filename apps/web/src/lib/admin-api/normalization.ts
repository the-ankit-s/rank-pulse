import type {
  AnswerKeySyncStatusDto,
  FinalKeyAlertResolveInput,
  FinalKeyImpactPreview,
  FinalKeyReleaseInput,
  FinalKeyRescoreResult,
  GoldenRunResult,
  GoldenTestCase,
  NormalizationFormulaConfig,
  NormalizationFormulaSlot,
  ObjectionSummary,
  ObjectionThresholds,
  ShadowDryRunRequest,
  ShadowDryRunResult,
} from "@repo/shared";
import { apiHttp } from "../http";
import type {
  AnswerKeyReleaseRow,
  GlobalFormulaTemplateRow,
  NormalizationPresetMap,
  NormalizationVersionRow,
  ObjectionReviewRow,
} from "./types";

export const normalizationAdminApi = {
  getPresets: () => apiHttp<NormalizationPresetMap>("/api/analytics/presets"),
  listGlobalFormulaTemplates: () =>
    apiHttp<{ templates: GlobalFormulaTemplateRow[] }>(
      "/api/admin/normalization/global-templates",
    ),
  listNormalizationVersions: (
    examCycleId: string,
    slot?: NormalizationFormulaSlot,
  ) =>
    apiHttp<{
      examCycleId: string;
      activeSlots: Record<NormalizationFormulaSlot, string | null>;
      versions: NormalizationVersionRow[];
    }>(`/api/admin/normalization/versions/${examCycleId}`, {
      query: slot ? { slot } : undefined,
    }),
  validateNormalization: (
    config: NormalizationFormulaConfig,
    goldenCases: GoldenTestCase[],
  ) =>
    apiHttp<GoldenRunResult>("/api/admin/normalization/validate", {
      method: "POST",
      body: { config, goldenCases },
    }),
  dryRunNormalization: (body: ShadowDryRunRequest) =>
    apiHttp<ShadowDryRunResult>("/api/admin/normalization/dry-run", {
      method: "POST",
      body,
    }),
  publishNormalization: (body: {
    examCycleId: string;
    formulaSlot: NormalizationFormulaSlot;
    config: NormalizationFormulaConfig;
    goldenCases: GoldenTestCase[];
    shadowDryRunPassed: boolean;
    dryRunSnapshotDigest: string;
  }) =>
    apiHttp<{
      formula: NormalizationVersionRow;
      goldenResult: GoldenRunResult;
    }>("/api/admin/normalization/publish", { method: "POST", body }),
  rollbackNormalization: (
    examCycleId: string,
    targetVersion: number,
    formulaSlot: NormalizationFormulaSlot = "PRIMARY",
  ) =>
    apiHttp<{ formula: NormalizationVersionRow }>(
      "/api/admin/normalization/rollback",
      { method: "POST", body: { examCycleId, formulaSlot, targetVersion } },
    ),
  runNormalizationNow: (examCycleId: string) =>
    apiHttp<{
      builtAt: string;
      totalVerified: number;
      minShiftSamplesForNorm: number;
    }>(`/api/admin/normalization/run-now/${examCycleId}`, { method: "POST" }),

  getFinalKeySyncStatus: (examCycleId: string) =>
    apiHttp<AnswerKeySyncStatusDto>(
      `/api/admin/final-key/sync-status/${examCycleId}`,
    ),
  resolveFinalKeyAlert: (alertId: string, body: FinalKeyAlertResolveInput) =>
    apiHttp<{ ok: boolean; status: string }>(
      `/api/admin/final-key/alerts/${alertId}/resolve`,
      { method: "POST", body },
    ),
  listFinalKeyReleases: (examCycleId: string) =>
    apiHttp<{ examCycleId: string; releases: AnswerKeyReleaseRow[] }>(
      `/api/admin/final-key/releases/${examCycleId}`,
    ),
  previewFinalKey: (body: FinalKeyReleaseInput) =>
    apiHttp<FinalKeyImpactPreview>("/api/admin/final-key/preview", {
      method: "POST",
      body,
    }),
  rescoreFinalKey: (body: FinalKeyReleaseInput) =>
    apiHttp<FinalKeyRescoreResult>("/api/admin/final-key/rescore", {
      method: "POST",
      body,
    }),
  rollbackFinalKey: (examCycleId: string, releaseId: string) =>
    apiHttp<{
      release: AnswerKeyReleaseRow;
      activeAnswerKeyReleaseId: string | null;
    }>("/api/admin/final-key/rollback", {
      method: "POST",
      body: { examCycleId, releaseId },
    }),

  getObjectionSummary: (examCycleId: string, shiftKey: string) =>
    apiHttp<ObjectionSummary>(`/api/analytics/${examCycleId}/objections`, {
      query: { shiftKey },
    }),
  listObjectionReviews: (examCycleId: string) =>
    apiHttp<{ examCycleId: string; reviews: ObjectionReviewRow[] }>(
      `/api/admin/objections/${examCycleId}`,
    ),
  updateObjectionThresholds: (examCycleId: string, body: ObjectionThresholds) =>
    apiHttp<{
      examCycleId: string;
      objectionThresholds: ObjectionThresholds;
    }>(`/api/admin/objections/${examCycleId}/thresholds`, {
      method: "PATCH",
      body,
    }),
  updateObjectionReview: (
    examCycleId: string,
    questionId: string,
    body: {
      shiftKey: string;
      decision: "OPEN" | "VERIFIED" | "DISMISSED";
      pinnedNote?: string | null;
    },
  ) =>
    apiHttp<{ review: ObjectionReviewRow }>(
      `/api/admin/objections/${examCycleId}/${encodeURIComponent(questionId)}`,
      { method: "PATCH", body },
    ),
};
