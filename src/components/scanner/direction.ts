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
// Scalp validation — feedback for paused/active states
//
// 3-step scan: Crown → Left Side → Right Side
//
// Angle detection uses lateralAsymmetry from the heuristics:
//
//   Crown (scalp_top):
//     Camera above head pointing down. Hair fills guide evenly,
//     coverageRatio high (≥0.40), centerOffsetX near 0.
//
//   Left side (scalp_left):
//     User tilts head RIGHT → left parietal faces camera →
//     more hair on LEFT half → lateralAsymmetry > SIDE_TILT_MIN
//
//   Right side (scalp_right):
//     User tilts head LEFT → right parietal faces camera →
//     more hair on RIGHT half → lateralAsymmetry < -SIDE_TILT_MIN
//
// KEY RELAXATIONS vs previous version:
//   - Face rejection is skipped for side views (face naturally
//     appears partially when tilting head sideways)
//   - Side tilt threshold lowered to 0.04 (very slight tilt ok)
//   - Crown coverage threshold lowered to 0.40
//   - partialFace block only fires for crown step
// ============================================================

export interface ScalpValidationResult {
  passes: boolean;
  warningMessage: string | null;
  shouldPause: boolean;
}

// When scalp confidence is at or above this level, skip
// positioning / area / centering micro-checks.
const HIGH_CONFIDENCE_BYPASS = 0.55;

// Minimum lateral asymmetry to consider a side tilt "detected".
// Very low — just needs a slight lean, not a full 90° tilt.
const SIDE_TILT_MIN = 0.04;

// Face confidence above which we reject — only for crown step.
// Side steps naturally show partial face, so we skip this check there.
const FACE_BLOCK_CONFIDENCE = 0.70;

export function validateScalp(
  instruction: ScanInstruction,
  scalp: ScalpDetectionResult,
  face: FacePresenceResult,
  isStable: boolean,
  inFocus: boolean
): ScalpValidationResult {

  // ── 1. Face block — ONLY for crown step, and only full face ──────────
  // Side views naturally show the side of your face, so we allow that.
  if (instruction === "scalp_top") {
    if (face.faceVisible && face.faceConfidence > FACE_BLOCK_CONFIDENCE && scalp.confidence < HIGH_CONFIDENCE_BYPASS) {
      return {
        passes: false,
        warningMessage: "Face detected — point camera down at your scalp",
        shouldPause: true,
      };
    }
    // Partial face on crown — only block if very confident it's a face
    if (face.partialFace && face.faceConfidence > 0.75 && scalp.confidence < HIGH_CONFIDENCE_BYPASS) {
      return {
        passes: false,
        warningMessage: "Tilt camera more — show the top of your head",
        shouldPause: true,
      };
    }
  }

  // ── 2. No scalp detected at all — pause with positioning hint ──────────
  if (scalp.confidence < SCALP_PAUSE_THRESHOLD) {
    return {
      passes: false,
      warningMessage: getPositioningHint(instruction),
      shouldPause: true,
    };
  }

  // ── 3. Scalp partially detected, not confident enough yet ──────────────
  if (!scalp.detected) {
    if (scalp.coverageRatio < 0.25) {
      return {
        passes: false,
        warningMessage: getPositioningHint(instruction),
        shouldPause: true,
      };
    }
    return {
      passes: false,
      warningMessage: "Hold steady — locking onto scalp",
      shouldPause: false,
    };
  }

  // ── 4. High-confidence fast-path ───────────────────────────────────────
  if (scalp.confidence >= HIGH_CONFIDENCE_BYPASS) {
    const angleResult = validateAngle(instruction, scalp);
    if (angleResult) return angleResult;

    if (!inFocus) {
      return { passes: false, warningMessage: "Hold still — camera focusing", shouldPause: false };
    }
    if (!isStable) {
      return { passes: false, warningMessage: "Hold still for analysis", shouldPause: false };
    }
    return { passes: true, warningMessage: null, shouldPause: false };
  }

  // ── 5. Below high-confidence — positioning checks ──────────────────────
  // Skip centering check for side views — hair won't be centered when tilted
  if (instruction === "scalp_top" && !scalp.centered) {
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

  const angleResult = validateAngle(instruction, scalp);
  if (angleResult) return angleResult;

  return { passes: true, warningMessage: null, shouldPause: false };
}

// ============================================================
// Angle Validation
//
// Uses lateralAsymmetry (leftDensity − rightDensity) from
// ExtendedScalpResult to detect side tilts.
//
//   lateralAsymmetry > +SIDE_TILT_MIN → more hair on LEFT
//     = device/head tilted so LEFT scalp is visible
//
//   lateralAsymmetry < -SIDE_TILT_MIN → more hair on RIGHT
//     = device/head tilted so RIGHT scalp is visible
//
//   ~0 → balanced = crown view
//
// Falls back to centerOffsetX if lateralAsymmetry unavailable.
// ============================================================

function validateAngle(
  instruction: ScanInstruction,
  scalp: ScalpDetectionResult
): ScalpValidationResult | null {
  const extended = scalp as ScalpDetectionResult & {
    centerOffsetX?: number;
    lateralAsymmetry?: number;
  };

  // Prefer lateralAsymmetry; fall back to centerOffsetX for compatibility
  const lateralAsymmetry = extended.lateralAsymmetry ?? 0;
  const offsetX = extended.centerOffsetX ?? 0;

  // Use whichever signal has larger magnitude as primary indicator
  const lateralSignal = Math.abs(lateralAsymmetry) > Math.abs(offsetX) * 0.5
    ? lateralAsymmetry
    : -offsetX; // centerOffsetX sign is inverted vs lateralAsymmetry

  switch (instruction) {

    case "scalp_top": {
      // Crown — hair should fill guide with reasonable coverage
      // Lowered from 0.55 to 0.40 — less strict for varying hair densities
      if (scalp.coverageRatio < 0.40) {
        return {
          passes: false,
          warningMessage: "Point camera straight down at top of head",
          shouldPause: false,
        };
      }
      // If heavily tilted sideways, nudge back — but very lenient (0.35)
      if (Math.abs(lateralSignal) > 0.35) {
        return {
          passes: false,
          warningMessage: "Keep head level — crown should face camera",
          shouldPause: false,
        };
      }
      return null;
    }

    case "scalp_left": {
      // User tilts head RIGHT → left parietal up → lateralSignal > SIDE_TILT_MIN
      // Very low threshold — any slight tilt is acceptable
      if (lateralSignal < SIDE_TILT_MIN) {
        return {
          passes: false,
          warningMessage: "Tilt your head to the RIGHT to show left scalp",
          shouldPause: false,
        };
      }
      return null;
    }

    case "scalp_right": {
      // User tilts head LEFT → right parietal up → lateralSignal < -SIDE_TILT_MIN
      if (lateralSignal > -SIDE_TILT_MIN) {
        return {
          passes: false,
          warningMessage: "Tilt your head to the LEFT to show right scalp",
          shouldPause: false,
        };
      }
      return null;
    }

    default:
      return null;
  }
}

// ============================================================
// Helpers
// ============================================================

function getPositioningHint(instruction: ScanInstruction): string {
  switch (instruction) {
    case "scalp_top":   return "Hold camera above head — point straight down";
    case "scalp_left":  return "Slightly tilt head RIGHT to show left scalp";
    case "scalp_right": return "Slightly tilt head LEFT to show right scalp";
    default:            return "Position scalp in the guide circle";
  }
}

function getCenteringHint(scalp: ScalpDetectionResult): string {
  if (scalp.centerOffset > 0.4) return "Reposition scalp in the guide circle";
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