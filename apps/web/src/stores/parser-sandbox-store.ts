import {
  type FieldTransform,
  type HtmlPreTransform,
  type NormalizedSubject,
  normalizeLegacyParserProfile,
  type ParserFingerprint,
  type ParserFixtureCase,
  type ParserProfileConfig,
  type ParserSelectorChain,
  parserProfileConfigSchema,
  type SelectorEntry,
  type SelectorFilter,
} from "@repo/shared";
import { create } from "zustand";
import { immer } from "zustand/middleware/immer";
import type {
  ParserRegressionResult,
  ParserSandboxResult,
  ParserSkeletonResult,
} from "@/lib/admin-api";

export type MetadataFieldKey = keyof ParserProfileConfig["metadata"];
export type QuestionChainKey =
  | "container"
  | "questionId"
  | "section"
  | "sectionFallback"
  | "optionRows"
  | "chosenOption"
  | "officialKey"
  | "optionTexts"
  | "statusToken";

export type PickerTargetKey =
  | { group: "metadata"; field: MetadataFieldKey }
  | { group: "questionBlock"; field: QuestionChainKey };

export interface ZodIssueItem {
  path: string;
  message: string;
}

export interface LoadedSampleFile {
  name: string;
  size: number;
  html: string;
}

export const EMPTY_STARTER_PROFILE: ParserProfileConfig = {
  schemaVersion: 1,
  strategyType: "nested_block",
  fingerprint: {
    hostPatterns: [],
    requiredSelectors: [],
    forbiddenSelectors: [],
    textMarkers: [],
  },
  fetch: {
    allowedHosts: [],
    timeoutMs: 10_000,
    allowedHeaders: {},
    encoding: "utf-8",
    retryCount: 0,
  },
  preTransforms: ["strip_comments", "strip_scripts"],
  skipUnknownSections: false,
  metadata: {
    candidateName: {
      selectors: [{ type: "css", expr: ".name" }],
      regexGroup: 1,
      transforms: ["trim"],
    },
    rollNumber: {
      selectors: [{ type: "css", expr: ".roll" }],
      regexGroup: 1,
      transforms: ["trim", "remove_spaces"],
    },
    dob: {
      selectors: [{ type: "css", expr: ".dob" }],
      regexGroup: 1,
      optional: true,
      transforms: ["trim"],
    },
    examDate: {
      selectors: [{ type: "css", expr: ".date" }],
      regexGroup: 1,
      transforms: ["trim"],
    },
    examTime: {
      selectors: [{ type: "css", expr: ".time" }],
      regexGroup: 1,
      transforms: ["trim"],
    },
    venue: {
      selectors: [{ type: "css", expr: ".venue" }],
      regexGroup: 1,
      transforms: ["trim"],
    },
    examSubject: {
      selectors: [{ type: "css", expr: ".subject" }],
      regexGroup: 1,
      transforms: ["trim"],
    },
  },
  questionBlock: {
    container: {
      selectors: [{ type: "css", expr: ".q" }],
      regexGroup: 1,
    },
    questionId: {
      selectors: [{ type: "css", expr: ".qid" }],
      regexGroup: 1,
      transforms: ["trim"],
    },
    section: {
      selectors: [{ type: "css", expr: ".sec" }],
      regexGroup: 1,
      transforms: ["trim"],
    },
    chosenOption: {
      selectors: [{ type: "css", expr: ".chosen" }],
      regexGroup: 1,
      transforms: ["trim"],
    },
    officialKey: {
      selectors: [{ type: "css", expr: ".key" }],
      regexGroup: 1,
      transforms: ["trim"],
    },
    optionTexts: {
      selectors: [{ type: "css", expr: ".opt" }],
      regexGroup: 1,
      transforms: ["trim", "normalize_unicode"],
    },
    statusToken: {
      selectors: [{ type: "css", expr: ".status" }],
      regexGroup: 1,
      transforms: ["trim"],
    },
  },
  tokenMap: {
    right: ["Right"],
    wrong: ["Wrong"],
    unattempted: ["Unattempted", "Not Answered", "--"],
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
  optionNormalizer: {
    trim: true,
    collapseWhitespace: true,
    caseFold: true,
  },
  integrity: {
    requiredMarkers: [],
    rejectScriptTags: false,
  },
};

function getTargetChain(
  profile: ParserProfileConfig,
  target: PickerTargetKey,
): ParserSelectorChain {
  if (target.group === "metadata") {
    return profile.metadata[target.field];
  }
  const existing = profile.questionBlock[target.field];
  if (existing) return existing;
  const created: ParserSelectorChain = {
    selectors: [{ type: "css", expr: "tr" }],
    regexGroup: 1,
  };
  profile.questionBlock[target.field] = created;
  return created;
}

function validateAndSerialize(profile: ParserProfileConfig): {
  rawJson: string;
  jsonError: string | null;
  zodIssues: ZodIssueItem[];
} {
  const rawJson = JSON.stringify(profile, null, 2);
  const parsed = parserProfileConfigSchema.safeParse(profile);
  return {
    rawJson,
    jsonError: null,
    zodIssues: parsed.success
      ? []
      : parsed.error.issues.map((i) => ({
          path: i.path.join("."),
          message: i.message,
        })),
  };
}

export function formatPickerTarget(target: PickerTargetKey): string {
  return `${target.group}.${target.field}`;
}

interface ParserSandboxState {
  loadedCycleId: string | null;
  loadedProfileId: string | null;
  activeProfileBaseline: ParserProfileConfig | null;
  draftProfile: ParserProfileConfig;
  rawJson: string;
  jsonError: string | null;
  zodIssues: ZodIssueItem[];
  editorMode: "visual" | "json";
  activePickerField: PickerTargetKey | null;

  sampleHtml: string;
  sampleFiles: LoadedSampleFile[];
  sampleSourceLabel: string;
  sampleExpanded: boolean;
  autoPreview: boolean;

  sandboxResult: ParserSandboxResult | null;
  skeletonResult: ParserSkeletonResult | null;
  fixtures: ParserFixtureCase[];
  regressionResult: ParserRegressionResult | null;

  setEditorMode: (mode: "visual" | "json") => void;
  setActivePickerField: (target: PickerTargetKey | null) => void;
  hydrateFromActive: (
    cycleId: string,
    profile: ParserProfileConfig,
    profileId?: string | null,
  ) => void;
  loadProfile: (profile: ParserProfileConfig, label?: string) => void;
  setRawJson: (json: string) => void;

  setSampleHtml: (html: string, label: string) => void;
  setSampleFiles: (files: LoadedSampleFile[]) => void;
  setSampleExpanded: (expanded: boolean) => void;
  setAutoPreview: (enabled: boolean) => void;
  setSandboxResult: (result: ParserSandboxResult | null) => void;
  setSkeletonResult: (result: ParserSkeletonResult | null) => void;
  addFixture: (fixture: ParserFixtureCase) => void;
  removeFixture: (id: string) => void;
  setRegressionResult: (result: ParserRegressionResult | null) => void;

  updateFetch: (patch: Partial<ParserProfileConfig["fetch"]>) => void;
  togglePreTransform: (transform: HtmlPreTransform) => void;
  setSkipUnknownSections: (skip: boolean) => void;
  addSelector: (target: PickerTargetKey, entry?: SelectorEntry) => void;
  removeSelector: (target: PickerTargetKey, index: number) => void;
  moveSelector: (
    target: PickerTargetKey,
    index: number,
    dir: "up" | "down",
  ) => void;
  updateSelector: (
    target: PickerTargetKey,
    index: number,
    patch: Partial<SelectorEntry>,
  ) => void;
  updateChainMeta: (
    target: PickerTargetKey,
    patch: {
      attribute?: string | undefined;
      regex?: string | undefined;
      regexGroup?: number;
      optional?: boolean;
      transforms?: FieldTransform[];
      filter?: SelectorFilter | undefined;
    },
  ) => void;
  applyPickedSelector: (
    target: PickerTargetKey,
    entry: SelectorEntry,
    mode?: "prepend" | "append" | "replace",
  ) => void;
  patchDraftProfile: (updater: (profile: ParserProfileConfig) => void) => void;

  setSectionMap: (map: Record<string, NormalizedSubject>) => void;
  setDefaultSubject: (subject: NormalizedSubject | undefined) => void;
  updateFingerprint: (patch: Partial<ParserFingerprint>) => void;
  updateOptionNormalizer: (
    patch: Partial<ParserProfileConfig["optionNormalizer"]>,
  ) => void;
  updateTokenList: (
    bucket: keyof ParserProfileConfig["tokenMap"],
    tokens: string[],
  ) => void;
  updateIntegrity: (patch: Partial<ParserProfileConfig["integrity"]>) => void;
  toggleEduquityColorMode: (enabled: boolean) => void;
}

export const useParserSandboxStore = create<ParserSandboxState>()(
  immer((set) => ({
    loadedCycleId: null,
    loadedProfileId: null,
    activeProfileBaseline: null,
    draftProfile: EMPTY_STARTER_PROFILE,
    rawJson: JSON.stringify(EMPTY_STARTER_PROFILE, null, 2),
    jsonError: null,
    zodIssues: [],
    editorMode: "visual",
    activePickerField: null,

    sampleHtml: "",
    sampleFiles: [],
    sampleSourceLabel: "No sample loaded",
    sampleExpanded: true,
    autoPreview: false,

    sandboxResult: null,
    skeletonResult: null,
    fixtures: [],
    regressionResult: null,

    setEditorMode: (mode) =>
      set((state) => {
        state.editorMode = mode;
        if (mode === "json") {
          const synced = validateAndSerialize(state.draftProfile);
          state.rawJson = synced.rawJson;
          state.jsonError = synced.jsonError;
          state.zodIssues = synced.zodIssues;
        }
      }),

    setActivePickerField: (target) =>
      set((state) => {
        state.activePickerField = target;
      }),

    hydrateFromActive: (cycleId, profile, profileId = null) =>
      set((state) => {
        const normalized = parserProfileConfigSchema.parse(
          normalizeLegacyParserProfile(profile),
        );
        state.loadedCycleId = cycleId;
        state.loadedProfileId = profileId;
        state.activeProfileBaseline = structuredClone(normalized);
        state.draftProfile = structuredClone(normalized);
        const synced = validateAndSerialize(normalized);
        state.rawJson = synced.rawJson;
        state.jsonError = synced.jsonError;
        state.zodIssues = synced.zodIssues;
        state.sandboxResult = null;
        state.regressionResult = null;
      }),

    loadProfile: (profile) =>
      set((state) => {
        const normalized = parserProfileConfigSchema.parse(
          normalizeLegacyParserProfile(profile),
        );
        state.draftProfile = structuredClone(normalized);
        const synced = validateAndSerialize(normalized);
        state.rawJson = synced.rawJson;
        state.jsonError = synced.jsonError;
        state.zodIssues = synced.zodIssues;
        state.regressionResult = null;
      }),

    setRawJson: (json) =>
      set((state) => {
        state.rawJson = json;
        try {
          const raw = JSON.parse(json) as unknown;
          const parsed = parserProfileConfigSchema.safeParse(
            normalizeLegacyParserProfile(raw),
          );
          if (!parsed.success) {
            state.jsonError = null;
            state.zodIssues = parsed.error.issues.map((i) => ({
              path: i.path.join("."),
              message: i.message,
            }));
            return;
          }
          state.jsonError = null;
          state.zodIssues = [];
          state.draftProfile = parsed.data;
          state.regressionResult = null;
        } catch (err) {
          state.jsonError =
            err instanceof Error ? err.message : "Invalid JSON syntax";
          state.zodIssues = [];
        }
      }),

    setSampleHtml: (html, label) =>
      set((state) => {
        state.sampleHtml = html;
        state.sampleFiles = [];
        state.sampleSourceLabel = label;
        state.skeletonResult = null;
      }),

    setSampleFiles: (files) =>
      set((state) => {
        state.sampleFiles = files;
        if (files.length === 0) {
          state.sampleHtml = "";
          state.sampleSourceLabel = "No sample loaded";
        } else {
          const totalKb = Math.round(
            files.reduce((sum, f) => sum + f.size, 0) / 1024,
          );
          state.sampleHtml = files.map((f) => f.html).join("\n");
          state.sampleSourceLabel =
            files.length === 1
              ? `${files[0]?.name ?? "sheet.html"} (${totalKb} KB)`
              : `${files.length} files merged (${totalKb} KB)`;
        }
        state.skeletonResult = null;
      }),

    setSampleExpanded: (expanded) =>
      set((state) => {
        state.sampleExpanded = expanded;
      }),

    setAutoPreview: (enabled) =>
      set((state) => {
        state.autoPreview = enabled;
      }),

    setSandboxResult: (result) =>
      set((state) => {
        state.sandboxResult = result;
      }),

    setSkeletonResult: (result) =>
      set((state) => {
        state.skeletonResult = result;
      }),

    addFixture: (fixture) =>
      set((state) => {
        if (state.fixtures.length >= 10) return;
        state.fixtures.push(fixture);
        state.regressionResult = null;
      }),

    removeFixture: (id) =>
      set((state) => {
        state.fixtures = state.fixtures.filter((f) => f.id !== id);
        state.regressionResult = null;
      }),

    setRegressionResult: (result) =>
      set((state) => {
        state.regressionResult = result;
      }),

    updateFetch: (patch) =>
      set((state) => {
        Object.assign(state.draftProfile.fetch, patch);
        const synced = validateAndSerialize(state.draftProfile);
        state.rawJson = synced.rawJson;
        state.zodIssues = synced.zodIssues;
      }),

    togglePreTransform: (transform) =>
      set((state) => {
        const list = state.draftProfile.preTransforms ?? [];
        state.draftProfile.preTransforms = list.includes(transform)
          ? list.filter((t) => t !== transform)
          : [...list, transform];
        const synced = validateAndSerialize(state.draftProfile);
        state.rawJson = synced.rawJson;
        state.zodIssues = synced.zodIssues;
      }),

    setSkipUnknownSections: (skip) =>
      set((state) => {
        state.draftProfile.skipUnknownSections = skip;
        const synced = validateAndSerialize(state.draftProfile);
        state.rawJson = synced.rawJson;
        state.zodIssues = synced.zodIssues;
      }),

    addSelector: (target, entry = { type: "css", expr: "" }) =>
      set((state) => {
        const chain = getTargetChain(state.draftProfile, target);
        chain.selectors.push(entry);
        const synced = validateAndSerialize(state.draftProfile);
        state.rawJson = synced.rawJson;
        state.zodIssues = synced.zodIssues;
      }),

    removeSelector: (target, index) =>
      set((state) => {
        const chain = getTargetChain(state.draftProfile, target);
        if (chain.selectors.length <= 1) return;
        chain.selectors.splice(index, 1);
        const synced = validateAndSerialize(state.draftProfile);
        state.rawJson = synced.rawJson;
        state.zodIssues = synced.zodIssues;
      }),

    moveSelector: (target, index, dir) =>
      set((state) => {
        const chain = getTargetChain(state.draftProfile, target);
        const swapIdx = dir === "up" ? index - 1 : index + 1;
        if (swapIdx < 0 || swapIdx >= chain.selectors.length) return;
        const curr = chain.selectors[index];
        const other = chain.selectors[swapIdx];
        if (!curr || !other) return;
        chain.selectors[index] = other;
        chain.selectors[swapIdx] = curr;
        const synced = validateAndSerialize(state.draftProfile);
        state.rawJson = synced.rawJson;
        state.zodIssues = synced.zodIssues;
      }),

    updateSelector: (target, index, patch) =>
      set((state) => {
        const chain = getTargetChain(state.draftProfile, target);
        const item = chain.selectors[index];
        if (!item) return;
        Object.assign(item, patch);
        const synced = validateAndSerialize(state.draftProfile);
        state.rawJson = synced.rawJson;
        state.zodIssues = synced.zodIssues;
      }),

    updateChainMeta: (target, patch) =>
      set((state) => {
        const chain = getTargetChain(state.draftProfile, target);
        if ("attribute" in patch) {
          chain.attribute = patch.attribute?.trim() || undefined;
        }
        if ("regex" in patch) {
          chain.regex = patch.regex?.trim() || undefined;
        }
        if (patch.regexGroup !== undefined) {
          chain.regexGroup = patch.regexGroup;
        }
        if (patch.optional !== undefined) {
          chain.optional = patch.optional;
        }
        if (patch.transforms !== undefined) {
          chain.transforms = patch.transforms;
        }
        if ("filter" in patch) {
          chain.filter = patch.filter;
        }
        const synced = validateAndSerialize(state.draftProfile);
        state.rawJson = synced.rawJson;
        state.zodIssues = synced.zodIssues;
      }),

    applyPickedSelector: (target, entry, mode = "prepend") =>
      set((state) => {
        const chain = getTargetChain(state.draftProfile, target);
        if (mode === "replace") {
          chain.selectors = [entry];
        } else {
          const exists = chain.selectors.some(
            (s) => s.type === entry.type && s.expr === entry.expr,
          );
          if (!exists) {
            if (mode === "prepend") {
              chain.selectors.unshift(entry);
            } else {
              chain.selectors.push(entry);
            }
          }
        }
        const synced = validateAndSerialize(state.draftProfile);
        state.rawJson = synced.rawJson;
        state.zodIssues = synced.zodIssues;
      }),

    patchDraftProfile: (updater) =>
      set((state) => {
        updater(state.draftProfile);
        const synced = validateAndSerialize(state.draftProfile);
        state.rawJson = synced.rawJson;
        state.zodIssues = synced.zodIssues;
      }),

    setSectionMap: (map) =>
      set((state) => {
        state.draftProfile.sectionMap = map;
        const synced = validateAndSerialize(state.draftProfile);
        state.rawJson = synced.rawJson;
        state.zodIssues = synced.zodIssues;
      }),

    setDefaultSubject: (subject) =>
      set((state) => {
        state.draftProfile.defaultSubject = subject;
        const synced = validateAndSerialize(state.draftProfile);
        state.rawJson = synced.rawJson;
        state.zodIssues = synced.zodIssues;
      }),

    updateFingerprint: (patch) =>
      set((state) => {
        state.draftProfile.fingerprint = {
          hostPatterns: [],
          requiredSelectors: [],
          forbiddenSelectors: [],
          textMarkers: [],
          ...state.draftProfile.fingerprint,
          ...patch,
        };
        const synced = validateAndSerialize(state.draftProfile);
        state.rawJson = synced.rawJson;
        state.zodIssues = synced.zodIssues;
      }),

    updateOptionNormalizer: (patch) =>
      set((state) => {
        Object.assign(state.draftProfile.optionNormalizer, patch);
        const synced = validateAndSerialize(state.draftProfile);
        state.rawJson = synced.rawJson;
        state.zodIssues = synced.zodIssues;
      }),

    updateTokenList: (bucket, tokens) =>
      set((state) => {
        state.draftProfile.tokenMap[bucket] = tokens;
        const synced = validateAndSerialize(state.draftProfile);
        state.rawJson = synced.rawJson;
        state.zodIssues = synced.zodIssues;
      }),

    updateIntegrity: (patch) =>
      set((state) => {
        Object.assign(state.draftProfile.integrity, patch);
        const synced = validateAndSerialize(state.draftProfile);
        state.rawJson = synced.rawJson;
        state.zodIssues = synced.zodIssues;
      }),

    toggleEduquityColorMode: (enabled) =>
      set((state) => {
        const qb = state.draftProfile.questionBlock;
        if (enabled) {
          qb.optionRows = qb.optionRows ?? {
            selectors: [{ type: "css", expr: "tr" }],
            regexGroup: 1,
            filter: {
              afterRowContaining: "Q.No:",
              mustContainTag: "img",
              excludeTextContaining: "Not Answered",
            },
          };
          qb.optionImageAttr = qb.optionImageAttr ?? "src";
          qb.colorStatus = qb.colorStatus ?? {
            indicatorSelector: { type: "css", expr: "td" },
            rightColors: ["green"],
            wrongColors: ["red"],
            correctKeyColors: ["yellow"],
            unattemptedColors: ["gray", "grey"],
          };
        } else {
          qb.colorStatus = undefined;
          qb.optionRows = undefined;
        }
        const synced = validateAndSerialize(state.draftProfile);
        state.rawJson = synced.rawJson;
        state.zodIssues = synced.zodIssues;
      }),
  })),
);
