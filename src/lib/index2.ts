import type { ScanInstruction, ScanStep } from "@/lib";

// ============================================================
// Scan Configuration — 4 angles × 6s each (24s total)
// ============================================================

export const SCAN_TOTAL_SECONDS = 6;          // per-step countdown
export const FRAME_CAPTURE_INTERVAL_MS = 350;
export const FRAME_SAMPLE_THROTTLE_MS  = 100;
export const MAX_STORED_FRAMES = 30;
export const MAX_UPLOAD_RETRIES = 3;
export const UPLOAD_TIMEOUT_MS = 15_000;
export const CHUNK_SIZE_BYTES = 256 * 1024;

// ============================================================
// Camera Constraints
// ============================================================

export const CAMERA_CONSTRAINTS: MediaStreamConstraints = {
  video: {
    facingMode: "user",
    width:  { ideal: 1280, min: 640 },
    height: { ideal: 720,  min: 480 },
    frameRate: { ideal: 30, min: 15 },
    aspectRatio: { ideal: 16 / 9 },
  },
  audio: false,
};

export const CAMERA_FALLBACK_CONSTRAINTS: MediaStreamConstraints = {
  video: {
    facingMode: "user",
    width:  { ideal: 640 },
    height: { ideal: 480 },
  },
  audio: false,
};

// ============================================================
// Brightness Thresholds
// ============================================================

export const BRIGHTNESS_TOO_DARK    = 30;
export const BRIGHTNESS_OVEREXPOSED = 240;

// ============================================================
// Scalp Detection Thresholds — STRICT: only real hair/scalp passes
// ============================================================

export const SCALP_CONFIDENCE_THRESHOLD = 0.45;   // was 0.65 — too high; smoothed conf for sides peaks ~0.55
export const SCALP_PAUSE_THRESHOLD      = 0.35;
export const SCALP_MIN_COVERAGE         = 0.30;   // was 0.45
export const SCALP_MIN_TEXTURE          = 0.20;
export const FACE_REJECTION_THRESHOLD   = 0.30;
export const SCALP_CENTER_TOLERANCE     = 0.40;   // was 0.30 — sides aren't centred by definition
export const SCALP_AREA_MIN_RATIO       = 0.30;
export const SCALP_AREA_MAX_RATIO       = 0.95;

/** Universal "is anything in frame at all" gate. Below this, the camera
 *  is pointed at the ceiling / table / wall. Hard pause everywhere. */
export const PRESENCE_MIN_COVERAGE      = 0.08;

// ============================================================
// Side-view tilt thresholds — RELAXED so a slight tilt is enough.
//
// Convention used by direction.ts:
//   lateralSignal = Math.abs(lat) > Math.abs(offX) * 0.5 ? lat : -offX
// POSITIVE lateralSignal = showing LEFT scalp (head tilted right).
// NEGATIVE lateralSignal = showing RIGHT scalp (head tilted left).
// ============================================================

// Side-view tilt — slight lean is enough
export const SIDE_TILT_MIN              = 0.08;   // was 0.12
export const SIDE_TILT_MAX              = 0.65;

// Hairline thresholds — much more forgiving
export const HAIRLINE_MIN_FACE_CONF     = 0.25;   // was 0.40 (now mostly unused)
export const HAIRLINE_MIN_HAIR_COVERAGE = 0.15;   // was 0.18
export const HAIRLINE_MAX_HAIR_COVERAGE = 0.88;   // was 0.70
/** Hair centroid must sit in upper half. If centerOffsetY drifts above
 *  this (more positive = lower in frame), hairline is no longer in frame. */
export const HAIRLINE_MAX_Y_OFFSET      = 0.20;

// ============================================================
// Focus / Motion
// ============================================================

export const FOCUS_SHARPNESS_THRESHOLD  = 10;
export const MOTION_STABILITY_THRESHOLD = 25;

// ============================================================
// Scan Steps — Crown → Hairline → Left → Right
// ============================================================

const PER_STEP_MS = SCAN_TOTAL_SECONDS * 1000;

export const DEFAULT_SCAN_STEPS: ScanStep[] = [
  { instruction: "scalp_top",   label: "Crown",    completed: false, timeRequired: PER_STEP_MS, startedAt: null, capturedImage: null },
  { instruction: "scalp_front", label: "Hairline", completed: false, timeRequired: PER_STEP_MS, startedAt: null, capturedImage: null },
  { instruction: "scalp_left",  label: "Left",     completed: false, timeRequired: PER_STEP_MS, startedAt: null, capturedImage: null },
  { instruction: "scalp_right", label: "Right",    completed: false, timeRequired: PER_STEP_MS, startedAt: null, capturedImage: null },
];

// ============================================================
// Instruction Display Labels
// ============================================================

export const INSTRUCTION_LABELS: Record<ScanInstruction, string> = {
  scalp_top:    "Show the crown of your head",
  scalp_front:  "Show your hairline and forehead",
  scalp_left:   "Tilt slightly right — show left side",
  scalp_right:  "Tilt slightly left — show right side",
};

export const INSTRUCTION_HINT: Record<ScanInstruction, string> = {
  scalp_top:    "Hold camera above your head, pointing straight down",
  scalp_front:  "Lower forehead toward camera — hairline at top of frame",
  scalp_left:   "Gently lean head to the right — just a slight tilt",
  scalp_right:  "Gently lean head to the left — just a slight tilt",
};

export const INSTRUCTION_SHORT: Record<ScanInstruction, string> = {
  scalp_top:    "Crown",
  scalp_front:  "Hairline",
  scalp_left:   "Left",
  scalp_right:  "Right",
};

// ============================================================
// MediaPipe CDN
// ============================================================

export const MEDIAPIPE_BASE_URL = "https://cdn.jsdelivr.net/npm/@mediapipe";

// ============================================================
// Rate Limiting
// ============================================================

export const RATE_LIMIT_UPLOAD_RPM  = 120;
export const RATE_LIMIT_SESSION_RPM = 10;
export const SESSION_TTL_MS         = 30 * 60 * 1000;