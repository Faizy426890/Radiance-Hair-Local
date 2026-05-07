"use client";

import { motion, AnimatePresence } from "framer-motion";
import type { ScanState } from "@/lib";

interface CameraViewProps {
  videoRef: React.RefObject<HTMLVideoElement>;
  isReady: boolean;
  scanState: ScanState;
  mediaPipeLoading: boolean;
}

// Brand colour
const BRAND = "#65834d";

// ============================================================
// Scalp Guide Circle — premium medical-grade positioning ring
// ============================================================

function ScalpGuideCircle({
  analysisActive,
  liveConfidence,
  hasWarning,
  isComplete,
  progressPercent,
}: {
  analysisActive: boolean;
  liveConfidence: number;
  hasWarning: boolean;
  isComplete: boolean;
  progressPercent: number;
}) {
  const W = 300, H = 300;
  const cx = 150, cy = 150;
  const r  = 110;

  // Inner ring shows live scalp-confidence (0-100%)
  const innerR = r - 18;
  const innerCirc = 2 * Math.PI * innerR;
  const innerOffset = innerCirc * (1 - liveConfidence / 100);

  // Outer ring shows step progress
  const outerCirc = 2 * Math.PI * r;
  const outerOffset = outerCirc * (1 - progressPercent / 100);

  const trackColor    = "rgba(255,255,255,0.18)";
  const innerTrack    = "rgba(255,255,255,0.10)";
  const activeColor   = isComplete
    ? "#34c759"
    : hasWarning
    ? "#ff453a"
    : analysisActive
    ? "#30d158"
    : BRAND;

  const confidenceColor = liveConfidence >= 45
    ? "#30d158"
    : liveConfidence >= 25
    ? "#ff9f0a"
    : "#ff453a";

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="absolute inset-0 w-full h-full pointer-events-none"
      style={{ zIndex: 3 }}
    >
      <defs>
        <mask id="scalp-mask">
          <rect width={W} height={H} fill="white" />
          <circle cx={cx} cy={cy} r={r} fill="black" />
        </mask>
        <radialGradient id="scalp-glow" cx="50%" cy="50%" r="50%">
          <stop offset="60%"  stopColor={activeColor} stopOpacity="0" />
          <stop offset="92%"  stopColor={activeColor} stopOpacity="0.18" />
          <stop offset="100%" stopColor={activeColor} stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Dimmed outside-circle vignette */}
      <rect
        width={W} height={H}
        fill="rgba(0,0,0,0.55)"
        mask="url(#scalp-mask)"
      />

      {/* Soft ambient glow inside guide */}
      {analysisActive && (
        <circle
          cx={cx} cy={cy} r={r - 4}
          fill="url(#scalp-glow)"
          style={{ animation: "pulseGlow 2.4s ease-in-out infinite" }}
        />
      )}

      {/* ── Outer ring: step progress ────────────────────────────── */}
      <circle
        cx={cx} cy={cy} r={r}
        fill="none"
        stroke={trackColor}
        strokeWidth={2.5}
      />
      <circle
        cx={cx} cy={cy} r={r}
        fill="none"
        stroke={activeColor}
        strokeWidth={3.5}
        strokeDasharray={outerCirc}
        strokeDashoffset={outerOffset}
        strokeLinecap="round"
        style={{
          transform: "rotate(-90deg)",
          transformOrigin: `${cx}px ${cy}px`,
          transition: "stroke-dashoffset 0.4s cubic-bezier(0.4,0,0.2,1), stroke 0.3s",
          filter: `drop-shadow(0 0 8px ${activeColor}cc)`,
        }}
      />

      {/* ── Inner ring: live scalp confidence ─────────────────────── */}
      <circle
        cx={cx} cy={cy} r={innerR}
        fill="none"
        stroke={innerTrack}
        strokeWidth={1.5}
        strokeDasharray="2 4"
        opacity={0.6}
      />
      <circle
        cx={cx} cy={cy} r={innerR}
        fill="none"
        stroke={confidenceColor}
        strokeWidth={2}
        strokeDasharray={innerCirc}
        strokeDashoffset={innerOffset}
        strokeLinecap="round"
        opacity={0.85}
        style={{
          transform: "rotate(-90deg)",
          transformOrigin: `${cx}px ${cy}px`,
          transition: "stroke-dashoffset 0.25s ease-out, stroke 0.3s",
          filter: `drop-shadow(0 0 4px ${confidenceColor}aa)`,
        }}
      />

      {/* ── Crosshair / centering reticle ───────────────────────── */}
      <g opacity={0.55} stroke={activeColor} strokeWidth={1.5} strokeLinecap="round">
        <line x1={cx - 8}  y1={cy}      x2={cx - 18} y2={cy} />
        <line x1={cx + 8}  y1={cy}      x2={cx + 18} y2={cy} />
        <line x1={cx}      y1={cy - 8}  x2={cx}      y2={cy - 18} />
        <line x1={cx}      y1={cy + 8}  x2={cx}      y2={cy + 18} />
      </g>

      {/* Center dot */}
      <circle
        cx={cx} cy={cy} r={2.5}
        fill={activeColor}
        style={{
          filter: `drop-shadow(0 0 4px ${activeColor})`,
          transition: "fill 0.25s",
        }}
      />

      {/* ── Corner brackets — premium scanner aesthetic ─────────── */}
      {[
        { x1: cx - r,      y1: cy - r + 22, x2: cx - r,      y2: cy - r,     x3: cx - r + 22, y3: cy - r },
        { x1: cx + r - 22, y1: cy - r,      x2: cx + r,      y2: cy - r,     x3: cx + r,      y3: cy - r + 22 },
        { x1: cx + r,      y1: cy + r - 22, x2: cx + r,      y2: cy + r,     x3: cx + r - 22, y3: cy + r },
        { x1: cx - r + 22, y1: cy + r,      x2: cx - r,      y2: cy + r,     x3: cx - r,      y3: cy + r - 22 },
      ].map((b, i) => (
        <g key={i} stroke={activeColor} strokeWidth={2.5} fill="none" strokeLinecap="round">
          <line x1={b.x1} y1={b.y1} x2={b.x2} y2={b.y2}
            style={{ filter: `drop-shadow(0 0 3px ${activeColor}aa)`, transition: "stroke 0.3s" }}
          />
          <line x1={b.x2} y1={b.y2} x2={b.x3} y2={b.y3}
            style={{ filter: `drop-shadow(0 0 3px ${activeColor}aa)`, transition: "stroke 0.3s" }}
          />
        </g>
      ))}
    </svg>
  );
}

// ============================================================
// Status Pill — feedback state
// ============================================================

interface Alert {
  icon: string;
  text: string;
  type: "error" | "warning" | "active" | "success";
}

const ALERT_STYLES = {
  error:   { bg: "rgba(255,69,58,0.14)",  border: "rgba(255,69,58,0.35)",  text: "#ff453a", dot: "#ff453a" },
  warning: { bg: "rgba(255,159,10,0.14)", border: "rgba(255,159,10,0.35)", text: "#ff9f0a", dot: "#ff9f0a" },
  active:  { bg: "rgba(48,209,88,0.14)",  border: "rgba(48,209,88,0.35)",  text: "#30d158", dot: "#30d158" },
  success: { bg: "rgba(52,199,89,0.14)",  border: "rgba(52,199,89,0.35)",  text: "#34c759", dot: "#34c759" },
};

function getAlert(scanState: ScanState): Alert | null {
  if (scanState.phase !== "scanning") return null;
  const warn  = scanState.warningMessage;
  const light = scanState.lightingMessage;

  if (light) return { icon: "💡", text: light, type: "warning" };

  if (warn?.includes("Face detected"))   return { icon: "👤", text: warn, type: "error" };
  if (warn?.includes("not detected"))    return { icon: "○",  text: warn, type: "error" };
  if (warn?.includes("Reposition"))      return { icon: "↻",  text: warn, type: "error" };
  if (warn?.includes("hide your face"))  return { icon: "↑",  text: warn, type: "error" };

  if (warn) return { icon: "⌖", text: warn, type: "warning" };

  if (scanState.analysisActive) {
    return { icon: "✓", text: "Analyzing scalp", type: "active" };
  }

  return null;
}

// ============================================================
// Main CameraView
// ============================================================

export function CameraView({
  videoRef,
  isReady,
  scanState,
  mediaPipeLoading,
}: CameraViewProps) {
  const hasWarning  = !!scanState.warningMessage || !!scanState.lightingMessage;
  const isScanning  = scanState.phase === "scanning";
  const isComplete  = scanState.phase === "complete";
  const isPaused    = isScanning && !scanState.analysisActive;
  const alert       = getAlert(scanState);

  const ringColor = isComplete
    ? "#34c759"
    : !isScanning
    ? `${BRAND}66`
    : scanState.analysisActive
    ? "#30d158"
    : hasWarning
    ? "#ff453a"
    : BRAND;

  return (
    <div className="flex flex-col items-center gap-3 w-full">

      {/* Status pill */}
      <div style={{ minHeight: 38, width: "100%" }}>
        <AnimatePresence mode="wait">
          {alert && isScanning && (
            <motion.div
              key={alert.text}
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.18 }}
              className="flex items-center gap-2.5 px-4 py-2 rounded-2xl w-full backdrop-blur-md"
              style={{
                background: ALERT_STYLES[alert.type].bg,
                border: `1px solid ${ALERT_STYLES[alert.type].border}`,
              }}
            >
              <span className="text-sm flex-shrink-0">{alert.icon}</span>
              <span
                className="text-[13px] font-semibold flex-1 leading-tight tracking-tight"
                style={{ color: ALERT_STYLES[alert.type].text }}
              >
                {alert.text}
              </span>
              <motion.span
                className="w-2 h-2 rounded-full flex-shrink-0"
                style={{ background: ALERT_STYLES[alert.type].dot }}
                animate={{ opacity: [1, 0.3, 1] }}
                transition={{ duration: 1.2, repeat: Infinity }}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Camera viewport */}
      <div
        className="relative w-full overflow-hidden rounded-3xl"
        style={{
          aspectRatio: "1/1",
          maxHeight: 360,
          background: "#0c0c0e",
          boxShadow: `0 0 0 2px ${ringColor}, 0 24px 60px rgba(0,0,0,0.28), 0 0 32px ${ringColor}33`,
          transition: "box-shadow 0.45s cubic-bezier(0.4,0,0.2,1)",
        }}
      >
        {/* Video */}
        <video
          ref={videoRef}
          autoPlay
          muted
          playsInline
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            transform: "scaleX(-1)",
            display: "block",
            filter: isPaused ? "saturate(0.7) brightness(0.92)" : "none",
            transition: "filter 0.4s ease",
          }}
          aria-label="Scalp camera preview"
        />

        {/* Scalp guide overlay */}
        {isReady && (
          <ScalpGuideCircle
            analysisActive={scanState.analysisActive}
            liveConfidence={scanState.liveConfidence}
            hasWarning={hasWarning}
            isComplete={isComplete}
            progressPercent={scanState.progressPercent}
          />
        )}

        {/* Live confidence chip — top-left of viewport */}
        {isScanning && isReady && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            className="absolute top-3 left-3 px-2.5 py-1 rounded-full backdrop-blur-md flex items-center gap-1.5"
            style={{
              background: "rgba(0,0,0,0.55)",
              border: `1px solid ${scanState.analysisActive ? "rgba(48,209,88,0.5)" : "rgba(255,255,255,0.15)"}`,
              zIndex: 5,
            }}
          >
            <motion.span
              className="w-1.5 h-1.5 rounded-full"
              style={{
                background: scanState.analysisActive ? "#30d158" : "#ff9f0a",
                boxShadow: `0 0 6px ${scanState.analysisActive ? "#30d158" : "#ff9f0a"}`,
              }}
              animate={{ opacity: scanState.analysisActive ? [1, 0.4, 1] : 1 }}
              transition={{ duration: 1.5, repeat: Infinity }}
            />
            <span className="text-white text-[10px] font-bold tracking-wider uppercase">
              {scanState.analysisActive ? "Live" : "Paused"}
            </span>
            <span className="text-white/70 text-[10px] font-semibold tabular-nums">
              {scanState.liveConfidence}%
            </span>
          </motion.div>
        )}

        {/* Step indicator chip — top-right */}
        {isScanning && isReady && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            className="absolute top-3 right-3 px-2.5 py-1 rounded-full backdrop-blur-md"
            style={{
              background: "rgba(0,0,0,0.55)",
              border: "1px solid rgba(255,255,255,0.15)",
              zIndex: 5,
            }}
          >
            <span className="text-white text-[10px] font-bold tracking-wider uppercase">
              {scanState.currentStepIndex + 1} / {scanState.steps.length}
            </span>
          </motion.div>
        )}

        {/* Scan sweep — only when actively analyzing */}
        {isScanning && isReady && scanState.analysisActive && (
          <div
            className="absolute left-[14%] right-[14%] h-[1.5px] pointer-events-none"
            style={{
              background: `linear-gradient(90deg, transparent, rgba(48,209,88,0.7), transparent)`,
              animation: "scanline 2.4s ease-in-out infinite",
              filter: "drop-shadow(0 0 4px rgba(48,209,88,0.6))",
              zIndex: 4,
            }}
          />
        )}

        {/* Paused overlay — subtle, premium */}
        <AnimatePresence>
          {isPaused && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25 }}
              className="absolute inset-0 flex items-center justify-center pointer-events-none"
              style={{ zIndex: 6 }}
            >
              <motion.div
                className="px-4 py-2 rounded-full backdrop-blur-lg flex items-center gap-2"
                initial={{ scale: 0.92 }}
                animate={{ scale: 1 }}
                style={{
                  background: "rgba(0,0,0,0.7)",
                  border: "1px solid rgba(255,255,255,0.18)",
                }}
              >
                <div className="flex gap-0.5">
                  <span className="block w-[3px] h-3 bg-white/85 rounded-sm" />
                  <span className="block w-[3px] h-3 bg-white/85 rounded-sm" />
                </div>
                <span className="text-white text-[11px] font-bold tracking-wider uppercase">
                  Analysis Paused
                </span>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Loading overlay */}
        {(!isReady || mediaPipeLoading) && (
          <div
            className="absolute inset-0 flex flex-col items-center justify-center gap-3"
            style={{ background: "rgba(12,12,14,0.95)", zIndex: 10 }}
          >
            <div
              className="w-10 h-10 rounded-full border-2"
              style={{
                borderColor: `${BRAND}33`,
                borderTopColor: BRAND,
                animation: "spin 0.8s linear infinite",
              }}
            />
            <p className="text-[12px] font-medium tracking-wide" style={{ color: "rgba(255,255,255,0.55)" }}>
              {mediaPipeLoading ? "Loading detection model…" : "Initializing camera…"}
            </p>
          </div>
        )}

        {/* Complete success overlay */}
        {isComplete && (
          <motion.div
            className="absolute inset-0 flex items-center justify-center"
            style={{ background: "rgba(52,199,89,0.18)", zIndex: 8 }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.3 }}
          >
            <motion.div
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ type: "spring", stiffness: 320, damping: 20 }}
              className="w-16 h-16 rounded-full flex items-center justify-center"
              style={{
                background: "#34c759",
                boxShadow: "0 0 0 6px rgba(52,199,89,0.25), 0 8px 24px rgba(52,199,89,0.4)",
              }}
            >
              <span className="text-3xl text-white font-bold">✓</span>
            </motion.div>
          </motion.div>
        )}
      </div>

      <style>{`
        @keyframes spin       { to { transform: rotate(360deg); } }
        @keyframes scanline   { 0%{top:14%} 50%{top:84%} 100%{top:14%} }
        @keyframes pulseGlow  { 0%,100%{ opacity: 0.45 } 50%{ opacity: 0.85 } }
      `}</style>
    </div>
  );
}