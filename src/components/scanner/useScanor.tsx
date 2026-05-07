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
// How many background snapshots to take per step
// Captured at BG_CAPTURE_THRESHOLDS[i] ms of cumulative valid time
// ============================================================
const BG_CAPTURE_THRESHOLDS = [1000, 2500, 4000, 5500] as const;
const PRIMARY_THRESHOLD     = 1000; // same as first bg threshold — best frame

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
      bgImages: CapturedScanImage[];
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
      // ── FIXED: countdown is purely cosmetic — it NEVER triggers completion.
      // Scan only completes via STEP_COMPLETE when all steps have images.
      if (state.phase !== "scanning") return state;
      const next = Math.max(0, state.countdownSeconds - action.delta);
      // Stop at 0.1s — never reach 0 via timer so we don't accidentally
      // trigger any listener watching for countdownSeconds === 0.
      return { ...state, countdownSeconds: Math.max(0.1, next) };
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
      // Flatten the 4 bg images per step into the backgroundImages array.
      // Downstream code that does backgroundImages[i] will get the first bg
      // image for step i — pass all 4 as consecutive entries if desired,
      // but keep backwards-compat by putting the best-match first.
      const newBgImages = [
        ...(state.backgroundImages ?? []),
        ...action.bgImages,
      ];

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
          phase: "complete",   // ← ONLY place phase becomes "complete"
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
        countdownSeconds: SCAN_TOTAL_SECONDS, // reset timer for next step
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

  // Primary capture (best frame) per step
  const stepPrimaryImageRef = useRef<Record<number, CapturedScanImage>>({});

  // 4 background captures per step — indexed as [stepIdx][slotIdx]
  const bgCapturedSlotsRef  = useRef<Record<number, Set<number>>>({});  // which slots taken
  const bgImagesRef         = useRef<Record<number, CapturedScanImage[]>>({});  // captured images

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

  function initStepSlots(stepIdx: number) {
    if (!bgCapturedSlotsRef.current[stepIdx]) {
      bgCapturedSlotsRef.current[stepIdx] = new Set();
    }
    if (!bgImagesRef.current[stepIdx]) {
      bgImagesRef.current[stepIdx] = [];
    }
  }

  function clearStepSlots(stepIdx: number) {
    delete stepPrimaryImageRef.current[stepIdx];
    delete bgCapturedSlotsRef.current[stepIdx];
    delete bgImagesRef.current[stepIdx];
  }

  const runLoop = useCallback((ts: number) => {
    if (!mountedRef.current) return;
    const state = scanStateRef.current;
    if (state.phase !== "scanning") { rafRef.current = null; return; }

    rafRef.current = requestAnimationFrame(runLoop);

    // ── Countdown tick — purely cosmetic, never triggers completion ───────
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
    const stepIdx     = state.currentStepIndex;

    void (async () => {
      const analysis = await analyzeFrame(video);
      if (!analysis || !mountedRef.current) return;
      if (scanStateRef.current.phase !== "scanning") return;

      // Background server-side upload — only when frame is fully valid
      if (analysis.valid) captureFrame(video, analysis, stepIdx);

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

      const finalWarning = lightingMsg ?? warningMessage;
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
        initStepSlots(stepIdx);

        const currentValidTime = stepValidTimeRef.current;
        const timeRequired     = scanStateRef.current.steps[stepIdx]?.timeRequired ?? 5000;

        // ── Primary capture at PRIMARY_THRESHOLD (best frame) ────────────
        if (
          currentValidTime >= PRIMARY_THRESHOLD &&
          !stepPrimaryImageRef.current[stepIdx]
        ) {
          const dataUrl = captureFrameDataUrl(video, 0.92);
          const blob    = await captureFrameBlob(video, 0.92);
          if (dataUrl && blob && mountedRef.current) {
            stepPrimaryImageRef.current[stepIdx] = {
              instruction,
              label: currentStep.label,
              dataUrl,
              blob,
              timestamp: Date.now(),
              frameAnalysis: analysis,
              isBestFrame: true,
            };
            console.log(`[useScanOrchestrator] ✓ primary captured for step ${stepIdx}`);
          }
        }

        // ── Background captures at each threshold (every ~2.5s) ──────────
        // Slots 0..3 fire at BG_CAPTURE_THRESHOLDS[0..3]
        for (let slot = 0; slot < BG_CAPTURE_THRESHOLDS.length; slot++) {
          const threshold = BG_CAPTURE_THRESHOLDS[slot]!;
          const slots     = bgCapturedSlotsRef.current[stepIdx]!;

          if (currentValidTime >= threshold && !slots.has(slot)) {
            slots.add(slot);
            const du = captureFrameDataUrl(video, 0.88);
            const bl = await captureFrameBlob(video, 0.88);
            if (du && bl && mountedRef.current) {
              bgImagesRef.current[stepIdx]!.push({
                instruction,
                label: currentStep.label,
                dataUrl: du,
                blob: bl,
                timestamp: Date.now(),
                frameAnalysis: analysis,
                isBestFrame: false,
              });
              console.log(
                `[useScanOrchestrator] ✓ bg slot ${slot} captured for step ${stepIdx} ` +
                `(total bg: ${bgImagesRef.current[stepIdx]!.length})`
              );
            }
          }
        }

        // ── Step complete — fires only after timeRequired AND primary image exists ──
        if (currentValidTime >= timeRequired && stepPrimaryImageRef.current[stepIdx]) {
          const primary = stepPrimaryImageRef.current[stepIdx]!;
          let   bgList  = bgImagesRef.current[stepIdx] ?? [];

          // If somehow no bg images yet (very fast device), force-capture now
          if (bgList.length === 0) {
            const du = captureFrameDataUrl(video, 0.88);
            const bl = await captureFrameBlob(video, 0.88);
            if (du && bl && mountedRef.current) {
              bgList = [{
                instruction, label: currentStep.label,
                dataUrl: du, blob: bl, timestamp: Date.now(),
                frameAnalysis: analysis, isBestFrame: false,
              }];
            }
          }

          if (primary && mountedRef.current) {
            console.log(
              `[useScanOrchestrator] ✓ STEP ${stepIdx} COMPLETE — ` +
              `primary + ${bgList.length} bg images`
            );
            stepValidTimeRef.current = 0;
            clearStepSlots(stepIdx);

            dispatch({
              type: "STEP_COMPLETE",
              capturedImage: primary,
              bgImages: bgList,
            });
          }
        }
      } else {
        // ── Decay valid time when scalp is lost ──────────────────────────
        const decayRate = shouldPause ? 0.8 : 0.2;
        stepValidTimeRef.current = Math.max(
          0,
          stepValidTimeRef.current - FRAME_SAMPLE_THROTTLE_MS * decayRate
        );

        // Full reset only when completely lost
        if (stepValidTimeRef.current === 0) {
          clearStepSlots(stepIdx);
          console.log(`[useScanOrchestrator] ✗ step ${stepIdx} reset — scalp lost`);
        }
      }
    })();
  }, [analyzeFrame, videoRef, captureFrame]);

  const start = useCallback(async () => {
    cancelLoop();
    stepValidTimeRef.current   = 0;
    lastTickRef.current        = 0;
    countdownPausedRef.current = true;
    stepPrimaryImageRef.current   = {};
    bgCapturedSlotsRef.current    = {};
    bgImagesRef.current           = {};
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
    stepPrimaryImageRef.current   = {};
    bgCapturedSlotsRef.current    = {};
    bgImagesRef.current           = {};
    resetConfidenceSmoothing();
    dispatch({ type: "RESET" });
  }, []);

  return { scanState, start, stop, reset };
}