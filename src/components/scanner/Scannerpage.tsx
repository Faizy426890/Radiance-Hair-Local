"use client";

/**
 * ScannerStep.tsx
 *
 * Wraps the existing ScannerPage/ScannerInner logic into a self-contained
 * quiz step. When the scan reaches the "complete" phase it calls onComplete()
 * so the parent quiz can advance to the next question.
 *
 * Usage inside HairQuiz:
 *   - Add a synthetic step `{ id: "scanner", type: "scanner", title: "…" }`
 *     to ALL_STEPS (between CONTACT_STEP and the first QUIZ_STEPS entry).
 *   - Render <ScannerStep onComplete={advance} onBack={goBack} /> for that step.
 *
 * The component is intentionally self-contained so it never breaks the rest
 * of the quiz; it just calls onComplete() when done.
 */

import { useCallback, useEffect, useRef, useState } from "react";

// ─── adjust these import paths to match your project ──────────────────────────
import { useCamera }          from "@/components/scanner/useCamera";
import { useMediaPipe }       from "@/components/scanner/useMediapipe";
import { useFrameCapture }    from "@/components/scanner/useFrameCapture";
import { useScanOrchestrator } from "@/components/scanner/useScanor";
import { CameraView }         from "@/components/scanner/CameraView";
import { InstructionPanel }   from "@/components/scanner/InstructionPanel";
import { PermissionScreen }   from "@/components/scanner/PermissionScreen";
import type { FrameAnalysis } from "@/lib";
// ──────────────────────────────────────────────────────────────────────────────

const BRAND = "#3a6b2c"; // match quiz green

interface ScannerStepProps {
  /** Called when the scan completes successfully — advances the quiz */
  onComplete: () => void;
  /** Called when the user taps Back */
  onBack: () => void;
}

export default function ScannerStep({ onComplete, onBack }: ScannerStepProps) {
  const {
    videoRef,
    isReady: cameraReady,
    error: cameraError,
    requestPermission,
    restart: restartCamera,
  } = useCamera();

  const {
    initialized: mediaPipeReady,
    loading: mediaPipeLoading,
    error: mediaPipeError,
    analyzeFrame,
  } = useMediaPipe();

  const [sessionId, setSessionId] = useState<string | null>(null);
  const sessionIdRef = useRef<string | null>(null);

  const { capture } = useFrameCapture(sessionId);
  const captureRef  = useRef(capture);
  useEffect(() => { captureRef.current = capture; }, [capture]);

  const stableCapture = useCallback(
    (video: HTMLVideoElement, analysis: FrameAnalysis, stepIndex: number) => {
      captureRef.current(video, analysis, stepIndex);
    },
    []
  );

  const { scanState, start, stop, reset } = useScanOrchestrator(
    analyzeFrame,
    videoRef,
    stableCapture
  );

  // Keep sessionId in sync
  useEffect(() => {
    if (scanState.sessionId && scanState.sessionId !== sessionIdRef.current) {
      sessionIdRef.current = scanState.sessionId;
      setSessionId(scanState.sessionId);
    }
  }, [scanState.sessionId]);

  // ── Auto-advance when scan completes ──────────────────────────────────────
  useEffect(() => {
    if (scanState.phase === "complete") {
      // Brief pause so the user sees the success state, then advance
      const timer = setTimeout(() => {
        onComplete();
      }, 1800);
      return () => clearTimeout(timer);
    }
  }, [scanState.phase, onComplete]);

  // Pause when tab hidden
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden && scanState.phase === "scanning") stop();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [scanState.phase, stop]);

  // Restart camera on orientation change
  useEffect(() => {
    const onOrientation = () => {
      if (scanState.phase === "scanning") {
        stop();
        setTimeout(() => void restartCamera(), 800);
      }
    };
    window.addEventListener("orientationchange", onOrientation);
    return () => window.removeEventListener("orientationchange", onOrientation);
  }, [scanState.phase, stop, restartCamera]);

  const isReady        = cameraReady && mediaPipeReady;
  const showPermission = !cameraReady;
  const showSuccess    = scanState.phase === "complete";

  const handleStart = useCallback(() => void start(), [start]);
  const handleReset = useCallback(() => { stop(); reset(); }, [stop, reset]);

  return (
    <div className="flex flex-col gap-6">

      {/* ── MediaPipe error banner ────────────────────────────────────── */}
      {mediaPipeError && (
        <div className="px-4 py-3 rounded-2xl text-center"
          style={{ background: "rgba(255,149,0,0.1)", border: "1px solid rgba(255,149,0,0.25)" }}>
          <p className="text-[12px] font-semibold text-orange-500">
            ⚠ AI model failed — please reload the page
          </p>
        </div>
      )}

      {/* ── Scanner card ─────────────────────────────────────────────── */}
      <div
        className="w-full rounded-3xl overflow-hidden"
        style={{
          background: "#ffffff",
          border: "1.5px solid #e5e5e0",
          boxShadow: "0 2px 12px rgba(0,0,0,0.06)",
        }}
      >
        {/* Success overlay */}
        {showSuccess && (
          <div className="flex flex-col items-center justify-center gap-4 py-10 px-6 text-center">
            {/* Animated checkmark */}
            <div
              className="w-16 h-16 rounded-full flex items-center justify-center"
              style={{ background: "#eef4eb" }}
            >
              <svg viewBox="0 0 24 24" fill="none" className="w-8 h-8">
                <path
                  d="M5 13l4 4L19 7"
                  stroke={BRAND}
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
            <div>
              <p className="text-[18px] font-semibold text-[#111111] mb-1">
                Scan Complete
              </p>
              <p className="text-[13px] text-[#888880]">
                Continuing to the next step…
              </p>
            </div>
            {/* Progress dots */}
            <div className="flex gap-1.5 mt-1">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="w-1.5 h-1.5 rounded-full animate-bounce"
                  style={{
                    background: BRAND,
                    animationDelay: `${i * 0.15}s`,
                    animationDuration: "0.8s",
                  }}
                />
              ))}
            </div>
          </div>
        )}

        {/* Permission screen */}
        {!showSuccess && showPermission && (
          <div className="p-5">
            <PermissionScreen
              error={cameraError}
              loading={false}
              onRequest={requestPermission}
              onRetry={restartCamera}
            />
          </div>
        )}

        {/*
          CameraView is ALWAYS mounted so videoRef is attached before the stream
          starts — prevents the blank-camera race condition after permission grant.
          Hidden via display:none (not unmounted) while permission/success screens show.
        */}
        <div
          style={{
            display: showSuccess || showPermission ? "none" : "flex",
            flexDirection: "column" as const,
            alignItems: "center",
            gap: "1rem",
            padding: "1rem",
          }}
        >
          <CameraView
            videoRef={videoRef}
            isReady={isReady}
            scanState={scanState}
            mediaPipeLoading={mediaPipeLoading}
          />

          <InstructionPanel scanState={scanState} />

          {/* Start / Retry button */}
          {scanState.phase !== "scanning" && isReady && (
            <button
              onClick={handleStart}
              className="w-full py-4 rounded-2xl font-semibold text-white text-[16px] transition-all duration-200 active:scale-[0.99]"
              style={{
                background: `linear-gradient(135deg, ${BRAND} 0%, #2d5422 100%)`,
                boxShadow: `0 6px 20px ${BRAND}44`,
              }}
            >
              {scanState.phase === "idle" ? "Begin Scalp Scan" : "Retry Scan"}
            </button>
          )}

          {/* Cancel during scan */}
          {scanState.phase === "scanning" && (
            <button
              onClick={stop}
              className="text-[13px] font-medium text-[#888880] hover:text-[#555550] transition-colors py-2"
            >
              Cancel scan
            </button>
          )}
        </div>

        {/* Footer badge */}
        <div className="flex items-center justify-center gap-1.5 py-3 border-t border-[#f0f0ed]">
          <div
            className="w-1.5 h-1.5 rounded-full animate-pulse"
            style={{ background: BRAND }}
          />
          <p className="text-[10px] font-semibold tracking-wider uppercase text-[#aaaaaa]">
            Processed locally · End-to-end encrypted
          </p>
        </div>
      </div>

      {/* ── Nav buttons ──────────────────────────────────────────────── */}
      <div className="flex gap-3 mt-2">
        {/* Back button */}
        <button
          onClick={onBack}
          aria-label="Go back"
          className="flex-shrink-0 w-14 h-14 rounded-2xl border-2 border-[#e5e5e0] bg-white
            flex items-center justify-center hover:bg-[#f0f0ed] transition-all duration-200 active:scale-[0.98]"
        >
          <svg viewBox="0 0 24 24" fill="none" className="w-5 h-5">
            <path
              d="M15 18l-6-6 6-6"
              stroke="#111111"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>

        {/* Skip button (visible when scan not yet started / not scanning) */}
        {scanState.phase !== "scanning" && !showSuccess && (
          <button
            onClick={onComplete}
            className="flex-1 border-2 border-[#e5e5e0] bg-white hover:bg-[#f0f0ed]
              text-[#555550] font-semibold text-[16px] py-4 px-6 rounded-2xl
              transition-all duration-200 active:scale-[0.99]"
          >
            Skip Scan
          </button>
        )}
      </div>
    </div>
  );
}