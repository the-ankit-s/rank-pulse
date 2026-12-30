import type {
  ParserAssignInput,
  ParserFixtureCase,
  ParserProfileConfig,
  ParserTestFetchRequest,
} from "@repo/shared";
import { apiHttp } from "../http";
import { downloadBlob } from "./helpers";
import type {
  GlobalParserTemplateRow,
  ParserFetchTestResult,
  ParserPresetRow,
  ParserRegressionResult,
  ParserRouterTestResult,
  ParserSandboxResult,
  ParserSkeletonResult,
  ParserVariantRow,
  ParserVersionDetailRow,
  ParserVersionRow,
  QuarantineRow,
} from "./types";

export const parserAdminApi = {
  listParserVariants: (examCycleId: string) =>
    apiHttp<{ examCycleId: string; variants: ParserVariantRow[] }>(
      `/api/admin/parser/variants/${examCycleId}`,
    ),
  updateParserVariant: (
    variantId: string,
    body: { enabled?: boolean; priority?: number; label?: string },
  ) =>
    apiHttp<{ variant: ParserVariantRow }>(
      `/api/admin/parser/variants/${variantId}`,
      { method: "PATCH", body },
    ),
  reorderParserVariants: (examCycleId: string, orderedVariantIds: string[]) =>
    apiHttp<{ ok: boolean }>(
      `/api/admin/parser/variants/${examCycleId}/reorder`,
      { method: "POST", body: { orderedVariantIds } },
    ),
  rollbackParserVariant: (
    examCycleId: string,
    variantKey: string,
    targetVersion: number,
  ) =>
    apiHttp<{ profile: ParserVersionDetailRow }>(
      `/api/admin/parser/variants/${examCycleId}/${encodeURIComponent(variantKey)}/rollback`,
      { method: "POST", body: { targetVersion } },
    ),
  listGlobalParserTemplates: () =>
    apiHttp<{ templates: GlobalParserTemplateRow[] }>(
      "/api/admin/parser/global-templates",
    ),
  createGlobalParserTemplate: (body: {
    variantKey: string;
    notes?: string | null;
    priority?: number;
    profile: ParserProfileConfig;
  }) =>
    apiHttp<{ template: GlobalParserTemplateRow }>(
      "/api/admin/parser/global-templates",
      { method: "POST", body },
    ),
  updateGlobalParserTemplate: (
    templateId: string,
    body: {
      variantKey?: string;
      notes?: string | null;
      priority?: number;
      profile?: ParserProfileConfig;
    },
  ) =>
    apiHttp<{ template: GlobalParserTemplateRow }>(
      `/api/admin/parser/global-templates/${templateId}`,
      { method: "PATCH", body },
    ),
  deleteGlobalParserTemplate: (templateId: string) =>
    apiHttp<{ deleted: boolean; templateId: string; variantKey: string }>(
      `/api/admin/parser/global-templates/${templateId}`,
      { method: "DELETE" },
    ),
  cloneGlobalParserTemplate: (
    templateId: string,
    body: {
      examCycleId: string;
      variantKey: string;
      label?: string;
      priority?: number;
    },
  ) =>
    apiHttp<{ profile: ParserVersionDetailRow; variant: ParserVariantRow }>(
      `/api/admin/parser/global-templates/${templateId}/clone`,
      { method: "POST", body },
    ),
  testParserRouter: (body: {
    examCycleId: string;
    html: string;
    sourceUrl?: string;
  }) =>
    apiHttp<ParserRouterTestResult>("/api/admin/parser/router-test", {
      method: "POST",
      body,
    }),
  listParserPresets: () =>
    apiHttp<{ presets: ParserPresetRow[] }>("/api/admin/parser/presets"),
  getParserVersionDetail: (examCycleId: string, versionId: string) =>
    apiHttp<{ profile: ParserVersionDetailRow }>(
      `/api/admin/parser/versions/${examCycleId}/${versionId}`,
    ),
  testFetchParserUrl: (body: ParserTestFetchRequest) =>
    apiHttp<ParserFetchTestResult>("/api/admin/parser/fetch-test", {
      method: "POST",
      body,
      timeout: Math.min(
        130_000,
        Math.max(20_000, (body.fetch.timeoutMs ?? 30_000) + 5_000),
      ),
    }),
  readFailedCaptureHtmlText: (quarantineId: string): Promise<string> =>
    apiHttp<string, "text">(
      `/api/admin/parser/failed-captures/${quarantineId}/html`,
      {
        responseType: "text",
        timeout: 30_000,
      },
    ),
  listParserVersions: (examCycleId: string) =>
    apiHttp<{ examCycleId: string; versions: ParserVersionRow[] }>(
      `/api/admin/parser/versions/${examCycleId}`,
    ),
  runParserSandbox: (profile: ParserProfileConfig, html: string) =>
    apiHttp<ParserSandboxResult>("/api/admin/parser/sandbox", {
      method: "POST",
      body: { profile, html },
    }),
  generateParserSkeleton: (
    html: string,
    options?: { maxLines?: number; collapseRepeats?: boolean },
  ) =>
    apiHttp<ParserSkeletonResult>("/api/admin/parser/skeleton", {
      method: "POST",
      body: { html, ...options },
    }),
  runParserRegression: (
    profile: ParserProfileConfig,
    fixtures: ParserFixtureCase[],
  ) =>
    apiHttp<ParserRegressionResult>("/api/admin/parser/regression", {
      method: "POST",
      body: { profile, fixtures },
    }),
  publishParser: (body: {
    examCycleId: string;
    profile: ParserProfileConfig;
    fixtures: ParserFixtureCase[];
    notes?: string;
  }) =>
    apiHttp<{
      parserProfile: ParserVersionRow;
      regression: ParserRegressionResult;
    }>("/api/admin/parser/publish", { method: "POST", body }),
  rollbackParser: (examCycleId: string, targetVersion: number) =>
    apiHttp<{ parserProfile: ParserVersionRow }>("/api/admin/parser/rollback", {
      method: "POST",
      body: { examCycleId, targetVersion },
    }),
  assignParserProfile: (body: ParserAssignInput) =>
    apiHttp<{
      parserProfile: ParserVersionRow;
      reused?: boolean;
      missingAllowedHosts?: string[];
    }>("/api/admin/parser/assign", {
      method: "POST",
      body,
    }),
  listFailedCaptures: (examCycleId?: string) =>
    apiHttp<{ captures: QuarantineRow[] }>(
      "/api/admin/parser/failed-captures",
      {
        query: examCycleId ? { examCycleId } : undefined,
      },
    ),
  downloadFailedCaptureHtml: async (quarantineId: string) => {
    const res = await apiHttp.raw(
      `/api/admin/parser/failed-captures/${quarantineId}/html`,
      { responseType: "blob", timeout: 30_000 },
    );
    if (!res._data) {
      throw new Error("Empty HTML capture response");
    }
    downloadBlob(res._data as Blob, `capture-${quarantineId}.html`);
  },
};
