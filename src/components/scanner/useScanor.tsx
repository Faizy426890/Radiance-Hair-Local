"use client";

import { useReducer, useRef, useCallback, useEffect } from "react";
import type {
  ScanState,
  UseScanOrchestratorReturn,
  FrameAnalysis,
  ScanInstruction,
  CapturedScanImage,
} from "@/lib";
import {
  DEFAULT_SCAN_STEPS,
  INSTRUCTION_LABELS,
  SCAN_TOTAL_SECONDS,
  FRAME_SAMPLE_THROTTLE_MS,
} from "@/lib/index2";
import {
  validateScalp,
  getLightingMessage,
} from "@/components/scanner/direction";
import { captureFrameDataUrl, captureFrameBlob } from "@/components/scanner/index";
import { v4 as uuidv4 } from "uuid";
import { createSession } from "@/components/scanner/uploadService";
import { resetConfidenceSmoothing } from "@/components/scanner/dynamic-loader";

// ============================================================
// State Machine
// ============================================================

type Action =
  | { type: "START"; sessionId: string }
  | { type: "STOP" }
  | { type: "RESET" }
  | {
      type: "FRAME_RESULT";
      analysis: FrameAnalysis;
      warningMessage: string | null;
      lightingMessage: string | null;
      analysisActive: boolean;
      liveConfidence: number;
    }
  | { type: "TICK_COUNTDOWN"; delta: number }
  | {
      type: "STEP_COMPLETE";
      capturedImage: CapturedScanImage;
      bgImage: CapturedScanImage;
    }
  | { type: "SCAN_COMPLETE" };

function buildInitialState(): ScanState {
  return {
    phase: "idle",
    currentStepIndex: 0,
    steps: DEFAULT_SCAN_STEPS.map((s) => ({ ...s })),
    countdownSeconds: SCAN_TOTAL_SECONDS,
    progressPercent: 0,
    currentInstruction: INSTRUCTION_LABELS["scalp_top"],
    warningMessage: null,
    lightingMessage: null,
    capturedFrameCount: 0,
    capturedImages: [],
    backgroundImages: [],
    bestFrameIndex: 0,
    sessionId: null,
    analysisActive: false,
    liveConfidence: 0,
  };
}

function reducer(state: ScanState, action: Action): ScanState {
  switch (action.type) {
    case "START":
      return {
        ...buildInitialState(),
        phase: "scanning",
        sessionId: action.sessionId,
        currentInstruction:
          INSTRUCTION_LABELS[DEFAULT_SCAN_STEPS[0]?.instruction ?? "scalp_top"],
      };

    case "STOP":
      return { ...state, phase: "idle", analysisActive: false };

    case "RESET":
      return buildInitialState();

    case "FRAME_RESULT": {
      if (state.phase !== "scanning") return state;
      return {
        ...state,
        warningMessage: action.warningMessage,
        lightingMessage: action.lightingMessage,
        analysisActive: action.analysisActive,
        liveConfidence: action.liveConfidence,
        capturedFrameCount: action.analysis.valid
          ? state.capturedFrameCount + 1
          : state.capturedFrameCount,
      };
    }

    case "TICK_COUNTDOWN": {
      if (state.phase !== "scanning") return state;
      const next = Math.max(0, state.countdownSeconds - action.delta);
      if (next <= 0) {
        return { ...state, countdownSeconds: 0, phase: "complete", progressPercent: 100 };
      }
      return { ...state, countdownSeconds: next };
    }

    case "STEP_COMPLETE": {
      const nextIndex = state.currentStepIndex + 1;
      const newSteps = state.steps.map((s, i) =>
        i === state.currentStepIndex
          ? { ...s, completed: true, capturedImage: action.capturedImage }
          : s
      );
      const completedCount = newSteps.filter((s) => s.completed).length;
      const progressPercent = Math.round((completedCount / newSteps.length) * 100);

      const newImages   = [...state.capturedImages, action.capturedImage];
      const newBgImages = [...(state.backgroundImages ?? []), action.bgImage];

      if (nextIndex >= newSteps.length) {
        return {
          ...state,
          steps: newSteps,
          currentStepIndex: nextIndex,
          progressPercent: 100,
          countdownSeconds: 0,
          currentInstruction: "Scan complete",
          warningMessage: null,
          capturedImages: newImages,
          backgroundImages: newBgImages,
          bestFrameIndex: newImages.length - 1,
          phase: "complete",
          analysisActive: false,
        };
      }

      const nextInstruction: ScanInstruction =
        newSteps[nextIndex]?.instruction ?? "scalp_top";

      return {
        ...state,
        steps: newSteps,
        currentStepIndex: nextIndex,
        progressPercent,
        currentInstruction: INSTRUCTION_LABELS[nextInstruction],
        warningMessage: null,
        capturedImages: newImages,
        backgroundImages: newBgImages,
        bestFrameIndex: newImages.length - 1,
      };
    }

    case "SCAN_COMPLETE":
      return {
        ...state,
        phase: "complete",
        progressPercent: 100,
        countdownSeconds: 0,
        analysisActive: false,
      };

    default:
      return state;
  }
}

// ============================================================
// useScanOrchestrator
// ============================================================

export function useScanOrchestrator(
  analyzeFrame: (video: HTMLVideoElement) => Promise<FrameAnalysis | null>,
  videoRef: React.RefObject<HTMLVideoElement | null>,
  captureFrame: (video: HTMLVideoElement, analysis: FrameAnalysis, stepIndex: number) => void
): UseScanOrchestratorReturn {
  const [scanState, dispatch] = useReducer(reducer, buildInitialState());

  const rafRef             = useRef<number | null>(null);
  const lastAnalysisRef    = useRef<number>(0);
  const lastTickRef        = useRef<number>(0);
  const stepValidTimeRef   = useRef<number>(0);
  const scanStateRef       = useRef(scanState);
  const mountedRef         = useRef(true);
  const countdownPausedRef = useRef(true);

  // Capture-state per step
  const stepPrimaryCapturedRef   = useRef<Set<number>>(new Set());
  const stepSecondaryCapturedRef = useRef<Set<number>>(new Set());
  const stepPrimaryImageRef      = useRef<Record<number, CapturedScanImage>>({});
  const stepSecondaryImageRef    = useRef<Record<number, CapturedScanImage>>({});

  useEffect(() => { scanStateRef.current = scanState; }, [scanState]);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; cancelLoop(); };
  }, []);

  function cancelLoop() {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }

  const runLoop = useCallback((ts: number) => {
    if (!mountedRef.current) return;
    const state = scanStateRef.current;
    if (state.phase !== "scanning") { rafRef.current = null; return; }

    rafRef.current = requestAnimationFrame(runLoop);

    // ── Countdown tick — only advances when NOT paused ────────────────────
    if (lastTickRef.current === 0) lastTickRef.current = ts;
    const tickDelta = (ts - lastTickRef.current) / 1000;
    lastTickRef.current = ts;

    if (!countdownPausedRef.current && tickDelta > 0 && tickDelta < 0.5) {
      dispatch({ type: "TICK_COUNTDOWN", delta: tickDelta });
    }

    // ── Throttle the heavy frame analysis ────────────────────────────────
    if (ts - lastAnalysisRef.current < FRAME_SAMPLE_THROTTLE_MS) return;
    lastAnalysisRef.current = ts;

    const video = videoRef.current;
    if (!video || video.readyState < 2) return;

    const currentStep = state.steps[state.currentStepIndex];
    if (!currentStep) return;
    const instruction = currentStep.instruction;

    void (async () => {
      const analysis = await analyzeFrame(video);
      if (!analysis || !mountedRef.current) return;
      if (scanStateRef.current.phase !== "scanning") return;

      // Background server-side upload — only when frame is fully valid
      if (analysis.valid) captureFrame(video, analysis, state.currentStepIndex);

      // ── Scalp validation ────────────────────────────────────────────
      const { passes, warningMessage, shouldPause } = validateScalp(
        instruction,
        analysis.scalp,
        analysis.face,
        analysis.motion.stable,
        analysis.focus.inFocus
      );

      const lightingMsg = analysis.brightness.state !== "perfect"
        ? getLightingMessage(analysis.brightness.state)
        : null;

      // Lighting trumps everything else as a UI message
      const finalWarning = lightingMsg ?? warningMessage;
      // Pause only if scalp truly not visible (shouldPause), lighting blocks are soft warnings
      const finalPause   = shouldPause;

      countdownPausedRef.current = finalPause || !passes;

      const liveConfidencePct = Math.round(analysis.scalp.confidence * 100);

      dispatch({
        type: "FRAME_RESULT",
        analysis,
        warningMessage: finalWarning,
        lightingMessage: lightingMsg,
        analysisActive: passes,
        liveConfidence: liveConfidencePct,
      });

      if (passes && analysis.valid) {
        stepValidTimeRef.current += FRAME_SAMPLE_THROTTLE_MS;

        const stepIdx      = scanStateRef.current.currentStepIndex;
        const timeRequired = scanStateRef.current.steps[stepIdx]?.timeRequired ?? 5000;

        // ── Primary capture (~1.0s of valid frames) ──────────────────
        const PRIMARY_THRESHOLD = 1000;
        if (
          stepValidTimeRef.current >= PRIMARY_THRESHOLD &&
          !stepPrimaryCapturedRef.current.has(stepIdx)
        ) {
          stepPrimaryCapturedRef.current.add(stepIdx);
          const dataUrl1 = captureFrameDataUrl(video, 0.9);
          const blob1    = await captureFrameBlob(video, 0.9);

          if (dataUrl1 && blob1 && mountedRef.current) {
            stepPrimaryImageRef.current[stepIdx] = {
              instruction,
              label: currentStep.label,
              dataUrl: dataUrl1,
              blob: blob1,
              timestamp: Date.now(),
              frameAnalysis: analysis,
              isBestFrame: true,
            };
          }
        }

        // ── Secondary capture (~2.5s) ─────────────────────────────────
        const SECONDARY_THRESHOLD = 2500;
        if (
          stepValidTimeRef.current >= SECONDARY_THRESHOLD &&
          !stepSecondaryCapturedRef.current.has(stepIdx)
        ) {
          stepSecondaryCapturedRef.current.add(stepIdx);
          const dataUrl2 = captureFrameDataUrl(video, 0.9);
          const blob2    = await captureFrameBlob(video, 0.9);

          if (dataUrl2 && blob2 && mountedRef.current) {
            stepSecondaryImageRef.current[stepIdx] = {
              instruction,
              label: currentStep.label,
              dataUrl: dataUrl2,
              blob: blob2,
              timestamp: Date.now(),
              frameAnalysis: analysis,
              isBestFrame: false,
            };
          }
        }

        // ── Step complete ─────────────────────────────────────────────
        if (stepValidTimeRef.current >= timeRequired) {
          // Fallback captures if any are missing
          if (!stepPrimaryImageRef.current[stepIdx]) {
            const du = captureFrameDataUrl(video, 0.9);
            const bl = await captureFrameBlob(video, 0.9);
            if (du && bl && mountedRef.current) {
              stepPrimaryImageRef.current[stepIdx] = {
                instruction, label: currentStep.label,
                dataUrl: du, blob: bl, timestamp: Date.now(),
                frameAnalysis: analysis, isBestFrame: true,
              };
            }
          }
          if (!stepSecondaryImageRef.current[stepIdx]) {
            const du2 = captureFrameDataUrl(video, 0.85);
            const bl2 = await captureFrameBlob(video, 0.85);
            if (du2 && bl2 && mountedRef.current) {
              stepSecondaryImageRef.current[stepIdx] = {
                instruction, label: currentStep.label,
                dataUrl: du2, blob: bl2, timestamp: Date.now(),
                frameAnalysis: analysis, isBestFrame: false,
              };
            }
          }

          const finalPrimary   = stepPrimaryImageRef.current[stepIdx];
          const finalSecondary = stepSecondaryImageRef.current[stepIdx];

          if (finalPrimary && finalSecondary && mountedRef.current) {
            stepValidTimeRef.current = 0;
            dispatch({
              type: "STEP_COMPLETE",
              capturedImage: finalPrimary,
              bgImage: finalSecondary,
            });
          }
        }
      } else {
        // ── Decay valid time when scalp is lost ──────────────────────
        // Gentle decay — 0.3x rate so brief interruptions don't reset progress.
        // Only aggressive decay when scalp truly disappears (shouldPause).
        const decayRate = shouldPause ? 0.8 : 0.2;
        stepValidTimeRef.current = Math.max(
          0,
          stepValidTimeRef.current - FRAME_SAMPLE_THROTTLE_MS * decayRate
        );

        if (stepValidTimeRef.current === 0) {
          const stepIdx = state.currentStepIndex;
          stepPrimaryCapturedRef.current.delete(stepIdx);
          stepSecondaryCapturedRef.current.delete(stepIdx);
          delete stepPrimaryImageRef.current[stepIdx];
          delete stepSecondaryImageRef.current[stepIdx];
        }
      }
    })();
  }, [analyzeFrame, videoRef, captureFrame]);

  const start = useCallback(async () => {
    cancelLoop();
    stepValidTimeRef.current   = 0;
    lastTickRef.current        = 0;
    countdownPausedRef.current = true;
    stepPrimaryCapturedRef.current.clear();
    stepSecondaryCapturedRef.current.clear();
    stepPrimaryImageRef.current   = {};
    stepSecondaryImageRef.current = {};
    resetConfidenceSmoothing();

    let sessionId: string;
    try { sessionId = await createSession(); }
    catch { sessionId = uuidv4(); }

    dispatch({ type: "START", sessionId });

    setTimeout(() => {
      if (mountedRef.current) {
        lastTickRef.current = 0;
        rafRef.current = requestAnimationFrame(runLoop);
      }
    }, 150);
  }, [runLoop]);

  const stop = useCallback(() => {
    cancelLoop();
    countdownPausedRef.current = true;
    dispatch({ type: "STOP" });
  }, []);

  const reset = useCallback(() => {
    cancelLoop();
    stepValidTimeRef.current   = 0;
    lastTickRef.current        = 0;
    countdownPausedRef.current = true;
    stepPrimaryCapturedRef.current.clear();
    stepSecondaryCapturedRef.current.clear();
    stepPrimaryImageRef.current   = {};
    stepSecondaryImageRef.current = {};
    resetConfidenceSmoothing();
    dispatch({ type: "RESET" });
  }, []);

  return { scanState, start, stop, reset };
}