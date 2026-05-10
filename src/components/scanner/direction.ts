import type {
  ScanInstruction,
  ScalpDetectionResult,
  FacePresenceResult,
  FrameAnalysis,
} from "@/lib";
import {
  SCALP_PAUSE_THRESHOLD,
  SCALP_AREA_MIN_RATIO,
  SCALP_AREA_MAX_RATIO,
} from "@/lib/index2";

// ============================================================
// Scalp validation — Crown (scalp_top) only
//
// STRICT rules:
//   1. Any frame where coverage < 0.08 → IMMEDIATE pause (hard gate)
//   2. Any frame where confidence < SCALP_PAUSE_THRESHOLD → IMMEDIATE pause
//   3. Face detected → IMMEDIATE pause (user must show only scalp)
//   4. Coverage must reach SCALP_MIN_COVERAGE before passes=true
//   5. HIGH_CONFIDENCE_BYPASS raised so micro-checks still run
// ============================================================

export interface ScalpValidationResult {
  passes: boolean;
  warningMessage: string | null;
  shouldPause: boolean;
}

// Only bypass micro-checks when we are extremely confident
const HIGH_CONFIDENCE_BYPASS = 0.80;

// Face confidence above which we hard-reject — any face = not scalp
const FACE_BLOCK_CONFIDENCE = 0.45;

export function validateScalp(
  instruction: ScanInstruction,
  scalp: ScalpDetectionResult,
  face: FacePresenceResult,
  isStable: boolean,
  inFocus: boolean
): ScalpValidationResult {

  // ── 0. IMMEDIATE pause: virtually nothing hair-like in guide circle ───
  // coverageRatio = 0 means the pixel guard zeroed everything → no scalp at all
  if (scalp.coverageRatio < 0.08 || scalp.confidence < 0.10) {
    return {
      passes: false,
      warningMessage: "Hold camera above head — point straight down at scalp",
      shouldPause: true,
    };
  }

  // ── 1. IMMEDIATE pause: any face detected ────────────────────────────
  // Crown view must show ONLY hair/scalp — no face whatsoever
  if (face.faceVisible && face.faceConfidence > FACE_BLOCK_CONFIDENCE) {
    return {
      passes: false,
      warningMessage: "Face detected — point camera down at the top of your head",
      shouldPause: true,
    };
  }
  if (face.partialFace && face.faceConfidence > 0.55) {
    return {
      passes: false,
      warningMessage: "Tilt camera more — show only the crown of your head",
      shouldPause: true,
    };
  }

  // ── 2. IMMEDIATE pause: confidence too low ────────────────────────────
  if (scalp.confidence < SCALP_PAUSE_THRESHOLD) {
    return {
      passes: false,
      warningMessage: "Hold camera above head — point straight down at scalp",
      shouldPause: true,
    };
  }

  // ── 3. Scalp detected but not confident enough yet ───────────────────
  if (!scalp.detected) {
    if (scalp.coverageRatio < 0.25) {
      return {
        passes: false,
        warningMessage: "Move camera closer — more scalp needed in frame",
        shouldPause: true,   // pause even here — don't let timer run on weak signal
      };
    }
    return {
      passes: false,
      warningMessage: "Hold steady — locking onto scalp",
      shouldPause: true,
    };
  }

  // ── 4. High-confidence fast-path ─────────────────────────────────────
  if (scalp.confidence >= HIGH_CONFIDENCE_BYPASS) {
    const angleResult = validateCrownAngle(scalp);
    if (angleResult) return angleResult;

    if (!inFocus) {
      return { passes: false, warningMessage: "Hold still — camera focusing", shouldPause: false };
    }
    if (!isStable) {
      return { passes: false, warningMessage: "Hold still for analysis", shouldPause: false };
    }
    return { passes: true, warningMessage: null, shouldPause: false };
  }

  // ── 5. Below high-confidence — full positioning checks ───────────────
  if (!scalp.centered) {
    return {
      passes: false,
      warningMessage: getCenteringHint(scalp),
      shouldPause: false,
    };
  }

  if (scalp.areaRatio < SCALP_AREA_MIN_RATIO) {
    return { passes: false, warningMessage: "Move camera closer to scalp", shouldPause: false };
  }

  if (scalp.areaRatio > SCALP_AREA_MAX_RATIO) {
    return { passes: false, warningMessage: "Move camera back slightly", shouldPause: false };
  }

  if (!inFocus) {
    return { passes: false, warningMessage: "Hold still — camera focusing", shouldPause: false };
  }

  if (!isStable) {
    return { passes: false, warningMessage: "Hold still for analysis", shouldPause: false };
  }

  const angleResult = validateCrownAngle(scalp);
  if (angleResult) return angleResult;

  return { passes: true, warningMessage: null, shouldPause: false };
}

// ============================================================
// Crown angle validation (scalp_top only)
// ============================================================

function validateCrownAngle(scalp: ScalpDetectionResult): ScalpValidationResult | null {
  // Crown needs meaningful coverage — real scalp fills the circle
  if (scalp.coverageRatio < 0.35) {
    return {
      passes: false,
      warningMessage: "Point camera straight down at top of head",
      shouldPause: false,
    };
  }

  const extended = scalp as ScalpDetectionResult & { lateralAsymmetry?: number; centerOffsetX?: number };
  const lat = extended.lateralAsymmetry ?? 0;
  const offX = extended.centerOffsetX ?? 0;
  const lateralSignal = Math.abs(lat) > Math.abs(offX) * 0.5 ? lat : -offX;

  // If heavily tilted sideways, nudge back to crown view
  if (Math.abs(lateralSignal) > 0.28) {
    return {
      passes: false,
      warningMessage: "Keep head level — crown should face camera directly",
      shouldPause: false,
    };
  }

  return null;
}

// ============================================================
// Helpers
// ============================================================

function getCenteringHint(scalp: ScalpDetectionResult): string {
  if (scalp.centerOffset > 0.4) return "Reposition — centre scalp in the guide circle";
  return "Centre scalp in the guide circle";
}

// ============================================================
// Lighting / Quality messages
// ============================================================

export function getLightingMessage(state: string): string | null {
  switch (state) {
    case "too_dark":    return "Lighting too low for scalp analysis";
    case "overexposed": return "Lighting too bright — reduce direct light";
    default:            return null;
  }
}

export function getQualityMessage(analysis: FrameAnalysis): string | null {
  if (!analysis.focus.inFocus) return "Camera out of focus";
  return null;
}