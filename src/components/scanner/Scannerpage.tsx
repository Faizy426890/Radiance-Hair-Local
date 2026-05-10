"use client";

/**
 * ScannerStep.tsx
 *
 * Drives the 4-angle scalp scan (Crown → Hairline → Left → Right).
 *
 * Bug fixes vs original:
 *  1. MIN_IMAGES is now derived from scanState.steps.length instead of
 *     a hardcoded 2. With 4 angles, we expect ≥4 valid primary images.
 *  2. Original `onComplete(allImages >= MIN ? allImages : allImages)` was
 *     a no-op (both branches identical). Now properly polls/retries until
 *     the deadline before falling through.
 *  3. Skip button used to call onComplete([]) even mid-scan, silently
 *     discarding captures. Skip is now only available before scan starts.
 *  4. CapturedScanImage.dataUrl is healed from blob via FileReader before
 *     onComplete fires — handles orchestrators that store blob but not
 *     dataUrl due to async race conditions.
 *  5. Console logs at every key stage for DevTools tracing.
 */

import { useCallback, useEffect, useRef, useState } from "react";

import { useCamera }           from "@/components/scanner/useCamera";
import { useMediaPipe }        from "@/components/scanner/useMediapipe";
import { useFrameCapture }     from "@/components/scanner/useFrameCapture";
import { useScanOrchestrator } from "@/components/scanner/useScanor";
import { CameraView }          from "@/components/scanner/CameraView";
import { InstructionPanel }    from "@/components/scanner/InstructionPanel";
import { PermissionScreen }    from "@/components/scanner/PermissionScreen";
import type { FrameAnalysis, CapturedScanImage } from "@/lib";

const BRAND         = "#3a6b2c";
const ADVANCE_DELAY = 1800; // ms — let user see the success state
const MAX_WAIT_MS   = 5000; // max extra time to wait for dataUrls to populate

interface ScannerStepProps {
  onComplete: (images: CapturedScanImage[]) => void;
  onBack: () => void;
}

// ── Heal images that have a blob but no dataUrl (common async race) ───────────
async function healDataUrls(images: CapturedScanImage[]): Promise<CapturedScanImage[]> {
  return Promise.all(
    images.map(
      (img): Promise<CapturedScanImage> =>
        new Promise((resolve) => {
          const valid =
            typeof img.dataUrl === "string" && img.dataUrl.startsWith("data:image/");
          if (valid) { resolve(img); return; }

          if (img.blob instanceof Blob && img.blob.size > 0) {
            const reader = new FileReader();
            reader.onload = () => {
              const result = reader.result as string;
              console.log(
                `[ScannerStep] ✓ healed "${img.instruction}" from blob ` +
                `(blobSize=${img.blob.size}, dataUrlLen=${result.length})`
              );
              resolve({ ...img, dataUrl: result });
            };
            reader.onerror = () => {
              console.warn(`[ScannerStep] ✗ FileReader failed for "${img.instruction}"`);
              resolve(img);
            };
            reader.readAsDataURL(img.blob);
          } else {
            console.warn(
              `[ScannerStep] ✗ no blob AND no dataUrl for "${img.instruction}" — keeping as-is`
            );
            resolve(img);
          }
        })
    )
  );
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

  const { scanState, start, stop } = useScanOrchestrator(
    analyzeFrame,
    videoRef,
    stableCapture
  );

  // Guard against onComplete firing more than once
  const completedRef = useRef(false);

  // Keep sessionId in sync
  useEffect(() => {
    if (scanState.sessionId && scanState.sessionId !== sessionIdRef.current) {
      sessionIdRef.current = scanState.sessionId;
      setSessionId(scanState.sessionId);
    }
  }, [scanState.sessionId]);

  // ── Auto-advance when scan completes ──────────────────────────────────────
  useEffect(() => {
    if (scanState.phase !== "complete" || completedRef.current) return;

    // Minimum is one valid primary per step (4 with the new config).
    // Falls back to 1 if for some reason there are no steps.
    const MIN_IMAGES = Math.max(1, scanState.steps.length);

    // Build the full image set: all primaries + ALL background frames
    const buildImageSet = (): CapturedScanImage[] => {
      const all: CapturedScanImage[] = [];
      scanState.capturedImages.forEach((primary) => all.push(primary));
      if (scanState.backgroundImages) {
        scanState.backgroundImages.forEach((bg) => all.push(bg));
      }
      return all;
    };

    const advance = async () => {
      if (completedRef.current) return;

      const raw = buildImageSet();

      // ── Diagnostic log — visible in browser DevTools ──────────────────────
      console.log(
        `[ScannerStep] phase=complete | ${raw.length} raw images (need ≥${MIN_IMAGES})`,
        raw.map((img, i) => ({
          i,
          instruction: img.instruction,
          isBestFrame: img.isBestFrame,
          hasDataUrl:  typeof img.dataUrl === "string" && img.dataUrl.startsWith("data:image/"),
          dataUrlLen:  img.dataUrl?.length ?? 0,
          hasBlob:     img.blob instanceof Blob,
          blobSize:    img.blob?.size ?? 0,
        }))
      );

      // ── Heal missing dataUrls from blobs ──────────────────────────────────
      let healed = await healDataUrls(raw);
      let valid  = healed.filter(
        (img) => typeof img.dataUrl === "string" && img.dataUrl.startsWith("data:image/")
      );
      console.log(`[ScannerStep] after heal: ${valid.length}/${raw.length} valid`);

      // ── If still below minimum, poll until deadline ───────────────────────
      if (valid.length < MIN_IMAGES) {
        console.warn(
          `[ScannerStep] only ${valid.length} valid images, need ${MIN_IMAGES}. ` +
          `Polling for up to ${MAX_WAIT_MS}ms…`
        );
        const deadline = Date.now() + MAX_WAIT_MS;
        while (Date.now() < deadline) {
          await new Promise((r) => setTimeout(r, 400));
          const retry       = buildImageSet();
          const retryHealed = await healDataUrls(retry);
          const retryValid  = retryHealed.filter(
            (img) => typeof img.dataUrl === "string" && img.dataUrl.startsWith("data:image/")
          );
          console.log(`[ScannerStep] poll: ${retryValid.length} valid`);
          if (retryValid.length >= MIN_IMAGES) {
            valid = retryValid;
            break;
          }
        }
      }

      completedRef.current = true;
      console.log(`[ScannerStep] ✓ calling onComplete with ${valid.length} images`);
      onComplete(valid);
    };

    const timer = setTimeout(() => void advance(), ADVANCE_DELAY);
    return () => clearTimeout(timer);
  }, [
    scanState.phase,
    scanState.capturedImages,
    scanState.backgroundImages,
    scanState.steps.length,
    onComplete,
  ]);

  // Pause when tab is hidden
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

  const capturedCount =
    scanState.capturedImages.length +
    (scanState.backgroundImages?.length ?? 0);

  // ── Skip only available before scan starts ────────────────────────────────
  // Original behaviour silently discarded captured images if user clicked
  // skip after scanning began.
  const canSkip = scanState.phase === "idle";
  const handleSkip = useCallback(() => {
    console.log("[ScannerStep] user skipped scan — onComplete([])");
    onComplete([]);
  }, [onComplete]);

  return (
    <div className="flex flex-col gap-6">

      {mediaPipeError && (
        <div
          className="px-4 py-3 rounded-2xl text-center"
          style={{ background: "rgba(255,149,0,0.1)", border: "1px solid rgba(255,149,0,0.25)" }}
        >
          <p className="text-[12px] font-semibold text-orange-500">
            ⚠ AI model failed — please reload the page
          </p>
        </div>
      )}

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
                {capturedCount} images captured — continuing…
              </p>
            </div>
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

          {scanState.phase === "scanning" && (
            <button
              onClick={stop}
              className="text-[13px] font-medium text-[#888880] hover:text-[#555550] transition-colors py-2"
            >
              Cancel scan
            </button>
          )}
        </div>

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

      <div className="flex gap-3 mt-2">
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

        {/* Skip is only shown before scan starts — never after */}
        {canSkip && (
          <button
            onClick={handleSkip}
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