import {
  addDecimal,
  computeAccuracyPct,
  formatDecimal,
  mulDecimalInt,
  parseDecimal,
  type SubmissionOutcome,
  subDecimal,
} from "@repo/shared";
import { create } from "zustand";
import { immer } from "zustand/middleware/immer";
import {
  type CutoffPreferenceItem,
  SAMPLE_PREFERENCE_CATALOG,
} from "@/lib/sample-scorecard";

export interface WhatIfAdjustedResult {
  rawScore: string;
  scoreDelta: string;
  accuracyPct: string;
  rightCount: number;
  wrongCount: number;
  unattemptedCount: number;
  attemptedCount: number;
}

/**
 * Pure non-destructive What-If calculation using exact scaled BigInt decimal math.
 * Never mutates the saved scorecard or calls write endpoints.
 */
export function computeWhatIfScore(options: {
  baseRawScore: string;
  baseRightCount: number;
  baseWrongCount: number;
  baseUnattemptedCount: number;
  rightMarks: string;
  wrongMarks: string;
  guessesSkipped: number;
  sillyMistakesFlipped: number;
}): WhatIfAdjustedResult {
  const skipped = Math.max(
    0,
    Math.min(options.guessesSkipped, options.baseWrongCount),
  );
  const maxFlips = options.baseWrongCount - skipped;
  const flipped = Math.max(0, Math.min(options.sillyMistakesFlipped, maxFlips));

  const rightMarks5 = parseDecimal(options.rightMarks);
  const wrongMarks5 = parseDecimal(options.wrongMarks);
  const absWrong5 = wrongMarks5 < 0n ? -wrongMarks5 : wrongMarks5;
  const baseRaw5 = parseDecimal(options.baseRawScore);

  // Skipping a wrong guess recovers |wrongMarks|.
  // Flipping a wrong silly mistake to right recovers |wrongMarks| + rightMarks.
  const skippedGain = mulDecimalInt(absWrong5, skipped);
  const flippedGain = mulDecimalInt(
    addDecimal(absWrong5, rightMarks5),
    flipped,
  );
  const totalDelta = addDecimal(skippedGain, flippedGain);
  const adjustedRaw = addDecimal(baseRaw5, totalDelta);

  const rightCount = options.baseRightCount + flipped;
  const wrongCount = options.baseWrongCount - skipped - flipped;
  const unattemptedCount = options.baseUnattemptedCount + skipped;
  const attemptedCount = rightCount + wrongCount;

  // Format signed delta cleanly
  const deltaStr = formatDecimal(subDecimal(adjustedRaw, baseRaw5));

  return {
    rawScore: formatDecimal(adjustedRaw),
    scoreDelta: totalDelta > 0n ? `+${deltaStr}` : deltaStr,
    accuracyPct: computeAccuracyPct(rightCount, attemptedCount),
    rightCount,
    wrongCount,
    unattemptedCount,
    attemptedCount,
  };
}

interface DiagnosticsState {
  activeSubmission: SubmissionOutcome | null;
  activeExamCycleId: string | null;
  guessesSkipped: number;
  sillyMistakesFlipped: number;
  preferences: CutoffPreferenceItem[];
  setActiveSubmission: (
    submission: SubmissionOutcome | null,
    examCycleId?: string | null,
  ) => void;
  setGuessesSkipped: (value: number) => void;
  setSillyMistakesFlipped: (value: number) => void;
  resetWhatIf: () => void;
  movePreference: (index: number, direction: "up" | "down") => void;
  removePreference: (id: string) => void;
  addPreference: (item: CutoffPreferenceItem) => void;
  resetPreferences: () => void;
}

export const useDiagnosticsStore = create<DiagnosticsState>()(
  immer((set) => ({
    activeSubmission: null,
    activeExamCycleId: null,
    guessesSkipped: 0,
    sillyMistakesFlipped: 0,
    preferences: SAMPLE_PREFERENCE_CATALOG.slice(0, 3),

    setActiveSubmission: (submission, examCycleId = null) =>
      set((state) => {
        state.activeSubmission = submission;
        state.activeExamCycleId = examCycleId;
        state.guessesSkipped = 0;
        state.sillyMistakesFlipped = 0;
      }),

    setGuessesSkipped: (value) =>
      set((state) => {
        state.guessesSkipped = Math.max(0, value);
      }),

    setSillyMistakesFlipped: (value) =>
      set((state) => {
        state.sillyMistakesFlipped = Math.max(0, value);
      }),

    resetWhatIf: () =>
      set((state) => {
        state.guessesSkipped = 0;
        state.sillyMistakesFlipped = 0;
      }),

    movePreference: (index, direction) =>
      set((state) => {
        const targetIndex = direction === "up" ? index - 1 : index + 1;
        if (targetIndex < 0 || targetIndex >= state.preferences.length) return;
        const current = state.preferences[index];
        const target = state.preferences[targetIndex];
        if (!current || !target) return;
        state.preferences[index] = target;
        state.preferences[targetIndex] = current;
      }),

    removePreference: (id) =>
      set((state) => {
        state.preferences = state.preferences.filter((item) => item.id !== id);
      }),

    addPreference: (item) =>
      set((state) => {
        if (!state.preferences.some((p) => p.id === item.id)) {
          state.preferences.push(item);
        }
      }),

    resetPreferences: () =>
      set((state) => {
        state.preferences = SAMPLE_PREFERENCE_CATALOG.slice(0, 3);
      }),
  })),
);
