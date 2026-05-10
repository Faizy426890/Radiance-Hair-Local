import type {
  ScanInstruction,
  ScalpDetectionResult,
  FacePresenceResult,
  FrameAnalysis,
} from "@/lib";
import {
  SCALP_PAUSE_THRESHOLD,
  PRESENCE_MIN_COVERAGE,
  SIDE_TILT_MIN,
  SIDE_TILT_MAX,
  HAIRLINE_MIN_HAIR_COVERAGE,
  HAIRLINE_MAX_HAIR_COVERAGE,
} from "@/lib/index2";

// ============================================================
// Per-step scalp validation — TUNED FOR SMOOTH PROGRESSION
//
// Strict rule (universal):  head MUST be in frame
// Lenient on:               tilt, slight motion, focus jitter,
//                           hand in frame, brief face-detection drops
//
//   scalp_top   → CROWN.    No face. Hair fills the circle.
//   scalp_front → HAIRLINE. Hair OR face present is enough — face
//                           detection is unreliable at extreme tilts,
//                           so we never pause solely on missing face.
//   scalp_left  → LEFT.     Just a slight rightward lean qualifies.
//   scalp_right → RIGHT.    Just a slight leftward lean qualifies.
// ============================================================

export interface ScalpValidationResult {
  passes: boolean;
  warningMessage: string | null;
  shouldPause: boolean;
}

const HIGH_CONFIDENCE_BYPASS = 0.55;   // was 0.78 — was unreachable with new thresholds
const FACE_BLOCK_CONFIDENCE  = 0.50;   // crown only

// Side-view sign convention (matches existing code):
//   lateralSignal > 0  → showing LEFT scalp  (head tilted right)
//   lateralSignal < 0  → showing RIGHT scalp (head tilted left)
function computeLateralSignal(scalp: ScalpDetectionResult): number {
  const extended = scalp as ScalpDetectionResult & { lateralAsymmetry?: number };
  const lat  = extended.lateralAsymmetry ?? 0;
  const offX = scalp.centerOffsetX ?? 0;
  return Math.abs(lat) > Math.abs(offX) * 0.5 ? lat : -offX;
}

// ============================================================
// Public dispatch
// ============================================================

export function validateScalp(
  instruction: ScanInstruction,
  scalp: ScalpDetectionResult,
  face: FacePresenceResult,
  _isStable: boolean,   // intentionally unused — slight motion is OK
  _inFocus: boolean     // intentionally unused — focus jitter is OK
): ScalpValidationResult {

  // ── UNIVERSAL: head not in frame at all → hard pause ──────────────
  // The ONE thing we are strict about: something must be there.
  // Both scalp signal AND face signal must be absent for this to fire.
  const faceConf = face.faceConfidence ?? 0;
  const noScalp  = scalp.coverageRatio < PRESENCE_MIN_COVERAGE &&
                   scalp.confidence    < 0.20;
  const noFace   = !face.faceVisible && !face.partialFace && faceConf < 0.15;

  if (noScalp && noFace) {
    return {
      passes: false,
      warningMessage: "Frame is empty — point camera at your head",
      shouldPause: true,
    };
  }

  // ── Dispatch per-step ────────────────────────────────────────────
  switch (instruction) {
    case "scalp_top":   return validateCrown(scalp, face);
    case "scalp_front": return validateHairline(scalp, face);
    case "scalp_left":  return validateSide(scalp, "left");
    case "scalp_right": return validateSide(scalp, "right");
    default:
      return { passes: false, warningMessage: "Unknown step", shouldPause: true };
  }
}

// ============================================================
// CROWN — top of head, no face
// ============================================================

function validateCrown(
  scalp: ScalpDetectionResult,
  face: FacePresenceResult
): ScalpValidationResult {

  // 1. Face present → user is pointing at their face, not crown
  if (face.faceVisible && face.faceConfidence > FACE_BLOCK_CONFIDENCE) {
    return {
      passes: false,
      warningMessage: "Face detected — point camera down at top of head",
      shouldPause: true,
    };
  }
  if (face.partialFace && face.faceConfidence > 0.60) {
    return {
      passes: false,
      warningMessage: "Tilt camera more — show only the crown",
      shouldPause: true,
    };
  }

  // 2. Confidence floor — slightly relaxed
  if (scalp.confidence < SCALP_PAUSE_THRESHOLD * 0.80) {
    return {
      passes: false,
      warningMessage: "Hold camera above head — point straight down",
      shouldPause: true,
    };
  }

  // 3. Need real hair
  if (!scalp.detected && scalp.coverageRatio < 0.20) {
    return softWarn("Move camera closer — more scalp needed");
  }

  // 4. High-confidence fast-path — pass without further checks
  if (scalp.confidence >= HIGH_CONFIDENCE_BYPASS) return PASS;

  // 5. Looser positioning
  if (scalp.centerOffset > 0.42) {
    return softWarn("Centre crown in guide circle");
  }

  // 6. Looser angle — only reject extreme sideways tilt
  const lateralSignal = computeLateralSignal(scalp);
  if (Math.abs(lateralSignal) > 0.42) {
    return softWarn("Keep head level — point straight down");
  }

  return PASS;
}

// ============================================================
// HAIRLINE — VERY FORGIVING
// At the angle this view requires (head tilted forward), face
// detection often drops out entirely. Hair coverage is the truth.
// ============================================================

// ============================================================
// HAIRLINE — face REQUIRED, distinguishes from crown view
// ============================================================

function validateHairline(
  scalp: ScalpDetectionResult,
  face: FacePresenceResult
): ScalpValidationResult {

  const faceConf = face.faceConfidence ?? 0;
  const faceSeen = face.faceVisible || face.partialFace;
  const coverage = scalp.coverageRatio;

  // STRICT: hairline needs a face signal — without it this is just a
  // crown view. Soft-warn (not pause) so users get gentle guidance.
  if (!faceSeen && faceConf < 0.25) {
    return softWarn("Tilt head down — show your hairline and forehead");
  }

  // Need at least some hair too
  if (coverage < HAIRLINE_MIN_HAIR_COVERAGE) {
    return softWarn("Bring hairline into top of frame");
  }

  return PASS;
}

// ============================================================
// SIDE views — slight tilt is enough
// ============================================================

function validateSide(
  scalp: ScalpDetectionResult,
  side: "left" | "right"
): ScalpValidationResult {

  // 1. Hair must be present
  if (scalp.coverageRatio < 0.12 && scalp.confidence < 0.30) {
    return softWarn(
      side === "left"
        ? "Show left side of your head"
        : "Show right side of your head"
    );
  }

  // 2. Tilt direction & magnitude — small lean qualifies
  const lateralSignal = computeLateralSignal(scalp);
  const orientedSignal = side === "left" ? lateralSignal : -lateralSignal;

  if (orientedSignal < SIDE_TILT_MIN) {
    return softWarn(
      side === "left"
        ? "Lean head a little to your right to show left scalp"
        : "Lean head a little to your left to show right scalp"
    );
  }
  if (orientedSignal > SIDE_TILT_MAX) {
    return softWarn("Too much tilt — straighten head a little");
  }

  return PASS;
}

// ============================================================
// Helpers
// ============================================================

const PASS: ScalpValidationResult = {
  passes: true,
  warningMessage: null,
  shouldPause: false,
};

function softWarn(msg: string): ScalpValidationResult {
  return { passes: false, warningMessage: msg, shouldPause: false };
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